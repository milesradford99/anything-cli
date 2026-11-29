import { GitHub, parseBus, resolveToken, type Transport } from './github.js'
import { exitCode, findResult, parseIssueRef, readTask, resultEnvelope, submit, waitResult } from './bus.js'
import { checkKey, RemoteError } from './task.js'
import type { Envelope } from '../runner.js'

// fork（anything-cli）：提交方。`catbus <命令> --remote gh:<owner>/<repo>` 和 `catbus-agent remote run` 都走这里。
// stdout 上的信封与在本机执行时一样（成功时就是 worker 那边 catbus 的原样输出），退出码也一样。

export interface RemoteFlags {
  bus: string | undefined
  timeoutMs: number
  async: boolean
  argv: string[]
}

export const DEFAULT_TIMEOUT_S = 300

/** 从 argv 里拿走 --remote 相关的选项（只看 `--` 之前的部分）。 */
export function splitRemoteFlags(argv: string[]): RemoteFlags {
  const out: string[] = []
  let bus: string | undefined
  let timeout = DEFAULT_TIMEOUT_S
  let async = false
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    if (a === '--') {
      out.push(...argv.slice(i))
      break
    }
    const eq = a.indexOf('=')
    const name = eq > 0 ? a.slice(0, eq) : a
    const inline = eq > 0 ? a.slice(eq + 1) : undefined
    if (name === '--remote') {
      if (inline != null) bus = inline
      else if (argv[i + 1]?.startsWith('gh:')) bus = argv[++i]
    } else if (name === '--remote-timeout') {
      const v = inline ?? argv[++i]
      const n = Number(v)
      if (!v || !Number.isFinite(n) || n <= 0) throw new RemoteError('USAGE', `--remote-timeout 需要一个正数（秒），收到的是 ${v ?? '空'}`)
      timeout = n
    } else if (name === '--remote-async') async = true
    else out.push(a)
  }
  return { bus, timeoutMs: timeout * 1000, async, argv: out }
}

/** `--` 之前有 --remote 时，命令交给远程 worker。 */
export function wantsRemote(argv: string[]): boolean {
  for (const a of argv) {
    if (a === '--') return false
    if (a === '--remote' || a.startsWith('--remote=')) return true
  }
  return false
}

function envelope(resource: string, action: string | null, data: unknown, err: RemoteError | null): Envelope {
  return {
    ok: err == null,
    platform: null,
    endpoint: null,
    resource,
    action,
    account: null,
    data: err ? null : data,
    page: null,
    error: err ? { code: err.code === 'REJECTED' ? 'UNSUPPORTED' : err.code, message: err.message, hint: err.hint, detail: err.detail } : null,
  }
}

function write(env: Envelope): number {
  process.stdout.write(JSON.stringify(env, null, process.stdout.isTTY ? 2 : undefined) + '\n')
  return exitCode(env)
}

export interface ClientDeps {
  transport?: Transport
  log?: (m: string) => void
}

async function connect(spec: string | undefined, deps: ClientDeps) {
  const bus = parseBus(spec)
  const key = checkKey(process.env.CATBUS_REMOTE_KEY)
  const token = await resolveToken()
  if (!token) throw new RemoteError('AUTH_REQUIRED', '没有 GitHub token：设置 CATBUS_REMOTE_TOKEN（只授权总线仓库的细粒度 token）', 'docs/fork/remote.md')
  return { bus, key, gh: new GitHub(bus.owner, bus.repo, token, deps.transport) }
}

/** `catbus <命令> --remote ...`：返回退出码。 */
export async function runRemote(argv: string[], deps: ClientDeps = {}): Promise<number> {
  const log = deps.log ?? ((m: string) => process.stderr.write(`${m}\n`))
  let flags: RemoteFlags
  try {
    flags = splitRemoteFlags(argv)
    const { bus, key, gh } = await connect(flags.bus, deps)
    const ttlMs = Math.max(flags.timeoutMs, 10 * 60_000)
    const { task, issue, ref } = await submit(gh, key, flags.argv, { target: bus.target, ttlMs })
    if (flags.async) return write(envelope('remote', 'submit', { task: ref, task_id: task.id, url: issue.html_url, state: 'submitted', expires_at: task.expires_at }, null))
    const result = await waitResult(gh, key, issue.number, task.id, { timeoutMs: flags.timeoutMs, log })
    return write(await resultEnvelope(gh, result, task))
  } catch (e) {
    const err = e instanceof RemoteError ? e : new RemoteError('ERROR', e instanceof Error ? e.message : String(e))
    return write(envelope('remote', 'run', null, err))
  }
}

/** `catbus-agent remote get <任务>`：取结果，还没完成时返回状态。 */
export async function getRemote(ref: string, spec: string | undefined, deps: ClientDeps = {}): Promise<number> {
  try {
    const parsed = parseIssueRef(ref)
    const { key, gh } = await connect(parsed.owner ? `gh:${parsed.owner}/${parsed.repo}` : spec, deps)
    const { issue, task } = await readTask(gh, key, parsed.number)
    const result = await findResult(gh, key, parsed.number, task.id)
    if (!result) {
      const labels = issue.labels.map((l) => (typeof l === 'string' ? l : l.name))
      const state = labels.includes('catbus:working') ? 'working' : 'submitted'
      return write(envelope('remote', 'get', { task: `gh:${gh.owner}/${gh.repo}#${issue.number}`, task_id: task.id, url: issue.html_url, state, expires_at: task.expires_at }, null))
    }
    return write(await resultEnvelope(gh, result, task))
  } catch (e) {
    const err = e instanceof RemoteError ? e : new RemoteError('ERROR', e instanceof Error ? e.message : String(e))
    return write(envelope('remote', 'get', null, err))
  }
}
