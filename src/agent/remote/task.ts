import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// fork（anything-cli）：远程任务的格式与签名。
//
// 一个任务就是“请在本机执行这一条 catbus 命令”。字段与状态对齐 A2A 的 Task 模型
// （TaskState：submitted / working / completed / failed / rejected / canceled；结果放在 artifacts 里），
// 以后把中介从 GitHub 换成 A2A 服务器或自建中转时，两端都不用改格式。
//
// 签名：HMAC-SHA256，密钥是双方共享的 CATBUS_REMOTE_KEY，签的是去掉 sig 之后按键排序的规范 JSON。
// 任务和结果都签：worker 只执行签名正确、没过期、没见过的任务；提交方只认签名正确的结果。
// 这样即使总线仓库的 token 泄露，没有密钥的人也下发不了任务、伪造不了结果。

export const TASK_VERSION = 1
/** 任务默认有效期。 */
export const DEFAULT_TTL_MS = 10 * 60_000
/** 任务最长有效期：再长的任务 worker 不收，防止签好的任务被囤起来以后再用。 */
export const MAX_TTL_MS = 24 * 3600_000
/** 允许的时钟偏差。 */
export const CLOCK_SKEW_MS = 5 * 60_000
/** 密钥最短长度（字符）。`catbus-agent remote keygen` 生成 43 个字符。 */
export const MIN_KEY_LENGTH = 32

export type TaskState = 'submitted' | 'working' | 'completed' | 'failed' | 'rejected' | 'canceled'

export interface RemoteTask {
  v: number
  /** 任务 ID，同时是幂等键。 */
  id: string
  /** catbus 的 argv（不含 --remote）。 */
  argv: string[]
  /** 交给哪个 worker；null 表示任意一个。 */
  target: string | null
  created_at: string
  expires_at: string
  nonce: string
  sig: string
}

/** A2A 风格的产物：结果信封直接放在里面，或者放在总线仓库的文件里（太大时）。 */
export type Artifact =
  | { artifactId: 'envelope'; parts: [{ kind: 'data'; data: unknown }] }
  | { artifactId: 'envelope'; parts: [{ kind: 'file'; file: { uri: string; sha256: string; size: number; mimeType: 'application/json' } }] }

export interface RemoteResult {
  v: number
  task_id: string
  state: Exclude<TaskState, 'submitted' | 'working'>
  worker: string
  started_at: string
  finished_at: string
  /** catbus 的退出码；没有执行时为 null。 */
  exit_code: number | null
  /** state 不是 completed / failed 时的说明（例如被拒绝的原因）。 */
  message: string | null
  artifacts: Artifact[]
  sig: string
}

export function newTaskId(): string {
  return `t_${Date.now().toString(36)}${randomBytes(6).toString('hex')}`
}

export function generateKey(): string {
  return randomBytes(32).toString('base64url')
}

export function checkKey(key: string | undefined): string {
  if (!key) throw new RemoteError('USAGE', '没有签名密钥：设置环境变量 CATBUS_REMOTE_KEY（两端相同）', 'catbus-agent remote keygen')
  if (key.length < MIN_KEY_LENGTH) throw new RemoteError('USAGE', `CATBUS_REMOTE_KEY 太短（至少 ${MIN_KEY_LENGTH} 个字符）`, 'catbus-agent remote keygen')
  return key
}

/** 规范 JSON：对象按键排序、不留空白，数组保持顺序。签名和校验都基于它。 */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  const obj = value as Record<string, unknown>
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`)
    .join(',')}}`
}

function mac(key: string, body: Record<string, unknown>): string {
  const { sig: _sig, ...rest } = body
  return `hmac-sha256:${createHmac('sha256', key).update(canonical(rest)).digest('base64url')}`
}

function sigOk(key: string, body: Record<string, unknown>): boolean {
  if (typeof body.sig !== 'string') return false
  const want = Buffer.from(mac(key, body))
  const got = Buffer.from(body.sig)
  return want.length === got.length && timingSafeEqual(want, got)
}

export function signTask(key: string, input: { argv: string[]; target?: string | null; ttlMs?: number; now?: number; id?: string }): RemoteTask {
  const now = input.now ?? Date.now()
  const ttl = Math.min(input.ttlMs ?? DEFAULT_TTL_MS, MAX_TTL_MS)
  const unsigned = {
    v: TASK_VERSION,
    id: input.id ?? newTaskId(),
    argv: input.argv,
    target: input.target ?? null,
    created_at: new Date(now).toISOString(),
    expires_at: new Date(now + ttl).toISOString(),
    nonce: randomBytes(12).toString('base64url'),
  }
  return { ...unsigned, sig: mac(key, unsigned) }
}

export function signResult(key: string, result: Omit<RemoteResult, 'sig' | 'v'>): RemoteResult {
  const unsigned = { v: TASK_VERSION, ...result }
  return { ...unsigned, sig: mac(key, unsigned) }
}

export class RemoteError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly hint: string | null = null,
    readonly detail: unknown = null,
  ) {
    super(message)
  }
}

const isStr = (v: unknown): v is string => typeof v === 'string'

/** 校验任务：结构、签名、有效期。不查是否见过（由 worker 的 seen 记录负责）。失败时抛 RemoteError('REJECTED')。 */
export function verifyTask(key: string, raw: unknown, now = Date.now()): RemoteTask {
  const t = raw as Record<string, unknown>
  const reject = (m: string) => new RemoteError('REJECTED', m)
  if (!t || typeof t !== 'object' || Array.isArray(t)) throw reject('任务不是对象')
  if (t.v !== TASK_VERSION) throw reject(`不认识的任务版本：${String(t.v)}`)
  if (!isStr(t.id) || !/^t_[a-z0-9]{8,40}$/.test(t.id)) throw reject('任务 id 不合法')
  if (!Array.isArray(t.argv) || !t.argv.length || !t.argv.every(isStr) || t.argv.length > 64) throw reject('argv 不合法')
  if (t.target !== null && !(isStr(t.target) && /^[a-z0-9][a-z0-9_-]{0,31}$/.test(t.target))) throw reject('target 不合法')
  if (!isStr(t.created_at) || !isStr(t.expires_at) || !isStr(t.nonce) || !isStr(t.sig)) throw reject('任务缺少字段')
  const extra = Object.keys(t).filter((k) => !['v', 'id', 'argv', 'target', 'created_at', 'expires_at', 'nonce', 'sig'].includes(k))
  if (extra.length) throw reject(`任务有多余的字段：${extra.join(', ')}`)
  if (!sigOk(key, t)) throw reject('签名不对（两端的 CATBUS_REMOTE_KEY 不一致，或任务被改过）')
  const created = Date.parse(t.created_at)
  const expires = Date.parse(t.expires_at)
  if (!Number.isFinite(created) || !Number.isFinite(expires)) throw reject('任务时间不合法')
  if (created > now + CLOCK_SKEW_MS) throw reject('任务的创建时间在未来（检查两端的时钟）')
  if (expires - created > MAX_TTL_MS) throw reject('任务有效期超过 24 小时')
  if (expires <= now) throw reject('任务已过期')
  return t as unknown as RemoteTask
}

/** 校验结果的签名和对应的任务 ID。 */
export function verifyResult(key: string, raw: unknown, taskId: string): RemoteResult {
  const r = raw as Record<string, unknown>
  if (!r || typeof r !== 'object' || r.task_id !== taskId) throw new RemoteError('UPSTREAM', '结果与任务不对应')
  if (!sigOk(key, r)) throw new RemoteError('UPSTREAM', '结果的签名不对：可能被伪造，已忽略', null, { task_id: taskId })
  return r as unknown as RemoteResult
}

// —— issue 正文与评论里的代码块 ——

const fence = (tag: string) => new RegExp('```' + tag + '\\s*\\n([\\s\\S]*?)\\n```')

export function extractBlock(text: string, tag: 'catbus-task' | 'catbus-result'): unknown {
  const m = fence(tag).exec(text)
  if (!m) return undefined
  try {
    return JSON.parse(m[1]!)
  } catch {
    return null
  }
}

export function block(tag: 'catbus-task' | 'catbus-result', value: unknown): string {
  return '```' + tag + '\n' + JSON.stringify(value, null, 2) + '\n```'
}
