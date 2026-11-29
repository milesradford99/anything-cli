import { createHash } from 'node:crypto'
import { appendFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { readTextIfExists, writeFileAtomic } from '../../core/fsutil.js'
import { catbusHome } from '../../core/paths.js'
import { type Envelope, type Runner, spawnRunner } from '../runner.js'
import type { GitHub, Issue } from './github.js'
import { checkArgv, type RemotePolicy } from './policy.js'
import { type Artifact, block, extractBlock, RemoteError, type RemoteResult, type RemoteTask, signResult, signTask, verifyResult, verifyTask } from './task.js'

// fork（anything-cli）：以私有 GitHub 仓库为总线的远程任务。
//
//   提交方（云端）：签名 → 开 issue（标签 catbus:submitted）→ 轮询评论，等 worker 交回签名的结果。
//   worker（本机）：轮询 catbus:submitted 的 issue → 校验发起人、签名、有效期、是否见过、白名单
//                  → 标成 catbus:working → 在子进程里执行 catbus → 评论交回结果 → 标成 completed / failed 并关闭。
//
// issue 的标签就是 A2A 的 TaskState，评论里的 catbus-result 是 A2A 风格的产物；在 GitHub 网页上就能看到全部过程（审计）。
// 结果太大放不进一条评论时，写进总线仓库的 results/<任务 id>.json，评论里只放路径和 sha256（也在签名里）。

export const LABELS = {
  submitted: 'catbus:submitted',
  working: 'catbus:working',
  completed: 'catbus:completed',
  failed: 'catbus:failed',
  rejected: 'catbus:rejected',
  canceled: 'catbus:canceled',
} as const

export const LABEL_STYLE: Record<keyof typeof LABELS, [string, string]> = {
  submitted: ['c5def5', '远程任务：等待本机 worker'],
  working: ['fbca04', '远程任务：执行中'],
  completed: ['0e8a16', '远程任务：已完成'],
  failed: ['d93f0b', '远程任务：执行失败'],
  rejected: ['b60205', '远程任务：被 worker 拒绝'],
  canceled: ['cccccc', '远程任务：已取消'],
}

export const targetLabel = (t: string) => `catbus:target:${t}`

/** 一条 issue 评论最多 65536 个字符；留出说明文字的余量。 */
export const INLINE_LIMIT = 60_000

export interface Submitted {
  task: RemoteTask
  issue: Issue
  ref: string
}

export function issueRef(gh: GitHub, n: number): string {
  return `gh:${gh.owner}/${gh.repo}#${n}`
}

/** 解析 `gh:owner/repo#12`、`#12` 或 `12`。 */
export function parseIssueRef(ref: string): { owner: string | null; repo: string | null; number: number } {
  const m = /^(?:gh:([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+))?#?(\d+)$/.exec(ref.trim())
  if (!m) throw new RemoteError('USAGE', `任务的写法不对：${ref}`, '写成 gh:<owner>/<repo>#<issue 号>')
  return { owner: m[1] ?? null, repo: m[2] ?? null, number: Number(m[3]) }
}

export async function submit(gh: GitHub, key: string, argv: string[], opts: { target?: string | null; ttlMs?: number } = {}): Promise<Submitted> {
  const checked = checkArgv(argv)
  const task = signTask(key, { argv, target: opts.target ?? null, ttlMs: opts.ttlMs })
  const body = [
    `catbus 远程任务 \`${task.id}\`，由本机 worker 执行${task.target ? `（\`${task.target}\`）` : ''}。`,
    '',
    `- 命令：\`${checked.platform} ${checked.command}\``,
    `- 过期：${task.expires_at}`,
    '',
    '请不要手动编辑下面的代码块：它带签名，改过之后 worker 会拒绝执行。',
    '',
    block('catbus-task', task),
  ].join('\n')
  const labels: string[] = [LABELS.submitted]
  if (task.target) labels.push(targetLabel(task.target))
  const issue = await gh.createIssue(`catbus ${checked.platform} ${checked.command}`, body, labels)
  return { task, issue, ref: issueRef(gh, issue.number) }
}

/** 从 issue 的评论里找签名正确的结果。没有时返回 null。 */
export async function findResult(gh: GitHub, key: string, n: number, taskId: string): Promise<RemoteResult | null> {
  const comments = await gh.listComments(n)
  for (const c of comments) {
    const raw = extractBlock(c.body ?? '', 'catbus-result')
    if (raw == null) continue
    try {
      return verifyResult(key, raw, taskId)
    } catch {
      // 签名不对的结果当作没看见：可能是伪造的
    }
  }
  return null
}

/** 读 issue 里的任务（不校验有效期，只校验签名）。 */
export async function readTask(gh: GitHub, key: string, n: number): Promise<{ issue: Issue; task: RemoteTask }> {
  const issue = await gh.getIssue(n)
  const raw = extractBlock(issue.body ?? '', 'catbus-task')
  if (raw == null) throw new RemoteError('USAGE', `${issueRef(gh, n)} 不是 catbus 远程任务`)
  const task = verifyTask(key, raw, Date.parse((raw as { created_at?: string }).created_at ?? '') || Date.now())
  return { issue, task }
}

export async function waitResult(
  gh: GitHub,
  key: string,
  n: number,
  taskId: string,
  opts: { timeoutMs: number; log?: (m: string) => void; signal?: AbortSignal },
): Promise<RemoteResult> {
  const deadline = Date.now() + opts.timeoutMs
  let interval = 2000
  let announced = false
  for (;;) {
    const result = await findResult(gh, key, n, taskId)
    if (result) return result
    if (Date.now() >= deadline) {
      throw new RemoteError('NETWORK', `等了 ${Math.round(opts.timeoutMs / 1000)} 秒，本机 worker 还没有交回结果`, `catbus-agent remote get ${issueRef(gh, n)}`, {
        task: issueRef(gh, n),
        task_id: taskId,
      })
    }
    if (!announced && Date.now() + 20_000 < deadline) {
      announced = true
      opts.log?.(`[catbus] 已提交远程任务 ${issueRef(gh, n)}，等待本机 worker…`)
    }
    await sleep(Math.min(interval, Math.max(0, deadline - Date.now())), undefined, { signal: opts.signal })
    interval = Math.min(interval * 1.5, 10_000)
  }
}

/** 把结果还原成 catbus 的信封：调用方拿到的和在本机执行时一样。 */
export async function resultEnvelope(gh: GitHub, result: RemoteResult, task: Pick<RemoteTask, 'argv'>): Promise<Envelope> {
  const part = result.artifacts[0]?.parts[0]
  if (part?.kind === 'data') return part.data as Envelope
  if (part?.kind === 'file') {
    const text = await gh.getFileRaw(part.file.uri)
    const sha = createHash('sha256').update(text).digest('hex')
    if (sha !== part.file.sha256) throw new RemoteError('UPSTREAM', `结果文件 ${part.file.uri} 的 sha256 与签名不符，已忽略`)
    return JSON.parse(text) as Envelope
  }
  const [platform = null, resource = null, action = null] = task.argv.filter((a) => !a.startsWith('-'))
  const code = result.state === 'rejected' ? 'UNSUPPORTED' : 'ERROR'
  return {
    ok: false,
    platform,
    endpoint: null,
    resource,
    action,
    account: null,
    data: null,
    page: null,
    error: {
      code,
      message: result.state === 'rejected' ? `本机 worker 拒绝执行：${result.message}` : (result.message ?? `远程任务${result.state}`),
      hint: result.state === 'rejected' ? '远程任务只能执行本机允许的读取类命令，见 docs/fork/remote.md' : null,
      detail: { remote: { state: result.state, worker: result.worker } },
    },
  }
}

const EXIT: Record<string, number> = {
  USAGE: 2,
  UNSUPPORTED: 2,
  CONFIRM_REQUIRED: 2,
  AUTH_REQUIRED: 3,
  AUTH_EXPIRED: 3,
  NOT_IMPLEMENTED: 4,
  RISK_CONTROL: 5,
  NETWORK: 6,
  UPSTREAM: 7,
}

/** 信封对应的退出码（AGENTS 6.4）。 */
export function exitCode(env: Envelope): number {
  return env.ok ? 0 : (EXIT[env.error?.code ?? ''] ?? 1)
}

// —— worker ——

export interface WorkerOptions {
  /** 只处理交给这个 target 的任务，以及没有指定 target 的任务。 */
  target: string | null
  /** 写在结果里的 worker 名字。 */
  name: string
  /** 单个任务的超时（毫秒）。 */
  timeoutMs: number
  runner?: Runner
  log?: (m: string) => void
  now?: () => number
}

interface Seen {
  [taskId: string]: number
}

export function seenFile(): string {
  return join(catbusHome(), 'agent', 'remote-seen.json')
}

export function auditFile(): string {
  return join(catbusHome(), 'agent', 'remote.log')
}

const labelNames = (issue: Issue) => issue.labels.map((l) => (typeof l === 'string' ? l : l.name))

export class Worker {
  private ignored = new Set<number>()
  private runner: Runner
  private log: (m: string) => void
  private now: () => number

  constructor(
    private gh: GitHub,
    private key: string,
    private policy: RemotePolicy,
    private opts: WorkerOptions,
  ) {
    this.runner = opts.runner ?? spawnRunner
    this.log = opts.log ?? ((m) => process.stderr.write(`${m}\n`))
    this.now = opts.now ?? Date.now
  }

  private authors(): string[] {
    return (this.policy.authors ?? [this.gh.owner]).map((a) => a.toLowerCase())
  }

  private async loadSeen(): Promise<Seen> {
    const text = await readTextIfExists(seenFile())
    let seen: Seen = {}
    try {
      seen = text ? (JSON.parse(text) as Seen) : {}
    } catch {}
    const now = this.now()
    for (const [id, exp] of Object.entries(seen)) if (exp < now) delete seen[id]
    return seen
  }

  private async markSeen(task: RemoteTask): Promise<void> {
    const seen = await this.loadSeen()
    seen[task.id] = Date.parse(task.expires_at)
    await mkdir(dirname(seenFile()), { recursive: true, mode: 0o700 })
    await writeFileAtomic(seenFile(), JSON.stringify(seen))
  }

  private async audit(entry: Record<string, unknown>): Promise<void> {
    await mkdir(dirname(auditFile()), { recursive: true, mode: 0o700 })
    await appendFile(auditFile(), `${JSON.stringify({ time: new Date(this.now()).toISOString(), ...entry })}\n`, { mode: 0o600 })
  }

  private async finish(issue: Issue, task: Pick<RemoteTask, 'id' | 'target'>, result: RemoteResult): Promise<void> {
    const text = JSON.stringify(result, null, 2)
    let body: string
    if (text.length <= INLINE_LIMIT) body = block('catbus-result', result)
    else {
      // 结果太大：信封写进仓库的文件里，评论里放指针（sha256 在签名里）
      const env = (result.artifacts[0]?.parts[0] as { data?: unknown }).data
      const content = JSON.stringify(env)
      const path = `results/${task.id}.json`
      await this.gh.putFile(path, content, `catbus: 远程任务 ${task.id} 的结果`)
      const artifact: Artifact = {
        artifactId: 'envelope',
        parts: [{ kind: 'file', file: { uri: path, sha256: createHash('sha256').update(content).digest('hex'), size: Buffer.byteLength(content), mimeType: 'application/json' } }],
      }
      const { sig: _s, v: _v, ...rest } = result
      body = block('catbus-result', signResult(this.key, { ...rest, artifacts: [artifact] }))
    }
    const summary = {
      completed: '✅ 已完成',
      failed: '⚠️ 执行失败',
      rejected: '⛔ 被拒绝',
      canceled: '已取消',
    }[result.state]
    await this.gh.comment(issue.number, `${summary}（worker \`${result.worker}\`${result.message ? `：${result.message}` : ''}）\n\n${body}`)
    const labels: string[] = [LABELS[result.state]]
    if (task.target) labels.push(targetLabel(task.target))
    await this.gh.updateIssue(issue.number, { labels, state: 'closed', state_reason: result.state === 'completed' ? 'completed' : 'not_planned' })
    await this.audit({ task: task.id, issue: issueRef(this.gh, issue.number), state: result.state, exit_code: result.exit_code, message: result.message })
  }

  private reject(issue: Issue, task: Pick<RemoteTask, 'id' | 'target'>, message: string): Promise<void> {
    const at = new Date(this.now()).toISOString()
    this.log(`[catbus-agent] 拒绝 ${issueRef(this.gh, issue.number)}：${message}`)
    return this.finish(issue, task, signResult(this.key, { task_id: task.id, state: 'rejected', worker: this.opts.name, started_at: at, finished_at: at, exit_code: null, message, artifacts: [] }))
  }

  /** 启动时把自己上次没做完的任务（catbus:working，target 是自己）标成失败。 */
  async recover(): Promise<number> {
    if (!this.opts.target) return 0
    const issues = await this.gh.listIssues({ labels: `${LABELS.working},${targetLabel(this.opts.target)}`, state: 'open' })
    let n = 0
    for (const issue of issues) {
      const raw = extractBlock(issue.body ?? '', 'catbus-task') as RemoteTask | null | undefined
      if (!raw || typeof raw.id !== 'string') continue
      const at = new Date(this.now()).toISOString()
      await this.finish(issue, raw, signResult(this.key, { task_id: raw.id, state: 'failed', worker: this.opts.name, started_at: at, finished_at: at, exit_code: null, message: 'worker 在执行中退出，任务没有完成', artifacts: [] }))
      n++
    }
    return n
  }

  /** 处理一轮：返回处理了几个任务。 */
  async poll(): Promise<number> {
    const issues = await this.gh.listIssues({ labels: LABELS.submitted, state: 'open', sort: 'created', direction: 'asc' })
    let handled = 0
    for (const issue of issues) {
      if ((issue as { pull_request?: unknown }).pull_request || this.ignored.has(issue.number)) continue
      const author = issue.user?.login?.toLowerCase() ?? ''
      if (!this.authors().includes(author)) {
        this.ignored.add(issue.number)
        this.log(`[catbus-agent] 忽略 ${issueRef(this.gh, issue.number)}：发起人 ${author || '未知'} 不在允许的发起人里`)
        await this.audit({ issue: issueRef(this.gh, issue.number), state: 'ignored', author })
        continue
      }
      const raw = extractBlock(issue.body ?? '', 'catbus-task') as Record<string, unknown> | null | undefined
      if (raw == null || typeof raw !== 'object') {
        this.ignored.add(issue.number)
        this.log(`[catbus-agent] 忽略 ${issueRef(this.gh, issue.number)}：没有 catbus-task 代码块`)
        continue
      }
      const rawTarget = typeof raw.target === 'string' ? raw.target : null
      if (rawTarget && rawTarget !== this.opts.target) continue // 交给别的 worker
      const ref = { id: typeof raw.id === 'string' && /^t_[a-z0-9]{8,40}$/.test(raw.id) ? raw.id : 't_invalid000', target: rawTarget }
      let task: RemoteTask
      try {
        task = verifyTask(this.key, raw, this.now())
        if ((await this.loadSeen())[task.id] != null) throw new RemoteError('REJECTED', '这个任务已经执行过（重放）')
        checkArgv(task.argv, this.policy)
      } catch (e) {
        await this.reject(issue, ref, e instanceof Error ? e.message : String(e))
        handled++
        continue
      }
      await this.markSeen(task)
      await this.gh.updateIssue(issue.number, { labels: [LABELS.working, ...(task.target ? [targetLabel(task.target)] : [])] })
      const started = new Date(this.now()).toISOString()
      this.log(`[catbus-agent] 执行 ${issueRef(this.gh, issue.number)}：catbus ${task.argv.join(' ')}`)
      const run = await this.runner(task.argv, { timeout: this.opts.timeoutMs })
      const env = run.envelope
      await this.finish(
        issue,
        task,
        signResult(this.key, {
          task_id: task.id,
          state: env.ok ? 'completed' : 'failed',
          worker: this.opts.name,
          started_at: started,
          finished_at: new Date(this.now()).toISOString(),
          exit_code: run.code ?? exitCode(env),
          message: env.ok ? null : `${env.error?.code}：${env.error?.message}`,
          artifacts: [{ artifactId: 'envelope', parts: [{ kind: 'data', data: env }] }],
        }),
      )
      handled++
    }
    return handled
  }

  /** 一直轮询，直到 signal 取消。网络错误时退避重试，不退出。 */
  async run(opts: { intervalMs: number; signal?: AbortSignal; once?: boolean }): Promise<void> {
    const recovered = await this.recover()
    if (recovered) this.log(`[catbus-agent] 把 ${recovered} 个上次中断的任务标成了失败`)
    let backoff = opts.intervalMs
    for (;;) {
      try {
        await this.poll()
        backoff = opts.intervalMs
      } catch (e) {
        if (opts.once) throw e
        const err = e as RemoteError
        this.log(`[catbus-agent] 轮询失败：${err.message}${err.hint ? `（${err.hint}）` : ''}`)
        if (err.code === 'AUTH_EXPIRED' || err.code === 'AUTH_REQUIRED') throw e
        backoff = Math.min(backoff * 2, 5 * 60_000)
      }
      if (opts.once || opts.signal?.aborted) return
      try {
        await sleep(backoff, undefined, { signal: opts.signal })
      } catch {
        return
      }
    }
  }
}

/** 建标签；检查仓库是私有的。 */
export async function initBus(gh: GitHub, target: string | null): Promise<{ repo: string; private: boolean; labels: string[] }> {
  const info = await gh.repoInfo()
  if (!info.private) {
    throw new RemoteError('USAGE', `${info.full_name} 是公开仓库：任务、结果和执行记录都会公开，不能当总线`, '新建一个私有仓库，见 docs/fork/remote.md')
  }
  const labels: string[] = []
  for (const [k, name] of Object.entries(LABELS) as Array<[keyof typeof LABELS, string]>) {
    const [color, desc] = LABEL_STYLE[k]
    await gh.ensureLabel(name, color, desc)
    labels.push(name)
  }
  if (target) {
    await gh.ensureLabel(targetLabel(target), 'ededed', `远程任务：交给 worker ${target}`)
    labels.push(targetLabel(target))
  }
  return { repo: info.full_name, private: info.private, labels }
}
