import { spawn } from 'node:child_process'
import type { Envelope } from '../runner.js'
import { checkArgv, RemoteError } from './policy.js'

// fork（anything-cli）：`catbus <命令> --remote [<总线>]` 的提交方。
//
// catbus 自己不实现中转：签名、总线（目前是私有 GitHub 仓库）、等结果都交给外部的 relay 命令（独立项目，
// 由环境变量 CATBUS_RELAY 指定，默认 `relay`）。这里只做三件事：
//   1. 提交前按内置规则检查命令（只读等，见 policy.ts），写错的命令不进队列；
//   2. 运行 `relay submit --kind catbus --input - --wait ...`，把 {argv} 写到它的 stdin；
//   3. 把 relay 交回的输出（就是执行端 catbus 的原样信封）写到 stdout，退出码与本机执行时一致。
// 执行端是 `catbus-agent remote-exec`（见 exec.ts），配在 relay worker 的执行器里。

export const RELAY_KIND = 'catbus'
export const DEFAULT_TIMEOUT_S = 300

export interface RemoteFlags {
  /** `--remote` 的值，原样交给 relay 的 --bus；不给时由 relay 读它自己的默认值（RELAY_BUS）。 */
  bus: string | undefined
  timeoutS: number
  async: boolean
  argv: string[]
}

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
      else if (/^[a-z][a-z0-9+.-]*:/.test(argv[i + 1] ?? '')) bus = argv[++i] // 形如 gh:owner/repo 的总线
    } else if (name === '--remote-timeout') {
      const v = inline ?? argv[++i]
      const n = Number(v)
      if (!v || !Number.isFinite(n) || n <= 0) throw new RemoteError('USAGE', `--remote-timeout 需要一个正数（秒），收到的是 ${v ?? '空'}`)
      timeout = n
    } else if (name === '--remote-async') async = true
    else out.push(a)
  }
  return { bus, timeoutS: timeout, async, argv: out }
}

/** CATBUS_RELAY：命令，按空白切开；含空格的路径写成 JSON 数组，例如 `["node","/a b/relay/src/cli.ts"]`。 */
export function relayCommand(): string[] {
  const raw = process.env.CATBUS_RELAY?.trim() || 'relay'
  if (raw.startsWith('[')) {
    try {
      const v = JSON.parse(raw)
      if (Array.isArray(v) && v.length && v.every((s) => typeof s === 'string' && s)) return v
    } catch {}
    throw new RemoteError('USAGE', 'CATBUS_RELAY 不是合法的 JSON 字符串数组')
  }
  return raw.split(/\s+/)
}

/** relay 命令行的信封（relay 项目的契约）。 */
interface RelayEnvelope {
  ok: boolean
  task: string | null
  task_id: string | null
  url: string | null
  state: string | null
  exit_code: number | null
  output: unknown
  message: string | null
  error: { code: string; message: string; hint: string | null } | null
}

function runRelay(args: string[], stdin: string): Promise<{ env: RelayEnvelope | null; code: number | null; stderr: string; spawnError: string | null }> {
  const [bin, ...pre] = relayCommand()
  return new Promise((resolve) => {
    const child = spawn(bin!, [...pre, ...args], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    const out: Buffer[] = []
    const err: Buffer[] = []
    child.stdout.on('data', (b: Buffer) => out.push(b))
    child.stderr.on('data', (b: Buffer) => {
      err.push(b)
      process.stderr.write(b) // relay 的进度提示（已提交、等待中）照样给人看
    })
    child.on('error', (e) => resolve({ env: null, code: null, stderr: '', spawnError: e.message }))
    child.stdin.on('error', () => {})
    child.stdin.end(stdin)
    child.on('close', (code) => {
      let env: RelayEnvelope | null = null
      try {
        env = JSON.parse(Buffer.concat(out).toString('utf8')) as RelayEnvelope
      } catch {}
      resolve({ env, code, stderr: Buffer.concat(err).toString('utf8'), spawnError: null })
    })
  })
}

const isEnvelope = (v: unknown): v is Envelope => !!v && typeof v === 'object' && 'ok' in v && 'error' in v

/** relay 的错误码 → catbus 的错误码（AGENTS 6.4）。 */
const CODE: Record<string, string> = { USAGE: 'USAGE', REJECTED: 'UNSUPPORTED', AUTH: 'AUTH_REQUIRED', RATE_LIMIT: 'NETWORK', NETWORK: 'NETWORK', TIMEOUT: 'NETWORK', UPSTREAM: 'UPSTREAM' }

const EXIT: Record<string, number> = { USAGE: 2, UNSUPPORTED: 2, CONFIRM_REQUIRED: 2, AUTH_REQUIRED: 3, AUTH_EXPIRED: 3, NOT_IMPLEMENTED: 4, RISK_CONTROL: 5, NETWORK: 6, UPSTREAM: 7 }

export function exitCode(env: Envelope): number {
  return env.ok ? 0 : (EXIT[env.error?.code ?? ''] ?? 1)
}

function errorEnvelope(argv: string[], code: string, message: string, hint: string | null, detail: unknown = null): Envelope {
  const [platform = null, resource = null, action = null] = argv.filter((a) => !a.startsWith('-'))
  return { ok: false, platform, endpoint: null, resource, action, account: null, data: null, page: null, error: { code, message, hint, detail } }
}

/** relay 的信封 → catbus 的信封。 */
export function toCatbus(argv: string[], r: RelayEnvelope): Envelope {
  const detail = { remote: { task: r.task, url: r.url, state: r.state } }
  if (!r.ok) {
    const code = CODE[r.error?.code ?? ''] ?? 'ERROR'
    return errorEnvelope(argv, code, `远程执行失败：${r.error?.message ?? '未知错误'}`, r.error?.hint ?? null, detail)
  }
  if (isEnvelope(r.output)) return r.output
  if (r.state === 'rejected') return errorEnvelope(argv, 'UNSUPPORTED', `执行端拒绝了这个任务：${r.message}`, '远程只能执行执行端允许的读取类命令，见 docs/fork/remote.md', detail)
  return errorEnvelope(argv, 'ERROR', `远程任务没有交回 catbus 的信封（${r.state}${r.message ? `：${r.message}` : ''}）`, null, detail)
}

function write(env: Envelope): number {
  process.stdout.write(JSON.stringify(env, null, process.stdout.isTTY ? 2 : undefined) + '\n')
  return exitCode(env)
}

/** `catbus <命令> --remote ...`：返回退出码。 */
export async function runRemote(argv: string[]): Promise<number> {
  let flags: RemoteFlags
  try {
    flags = splitRemoteFlags(argv)
  } catch (e) {
    return write(errorEnvelope(argv, 'USAGE', (e as Error).message, null))
  }
  let title: string
  try {
    const c = checkArgv(flags.argv)
    title = `catbus ${c.platform} ${c.command}`
  } catch (e) {
    const err = e as RemoteError
    return write(errorEnvelope(flags.argv, err.code ?? 'USAGE', err.message, err.hint ?? null))
  }
  const args = ['submit', '--kind', RELAY_KIND, '--input', '-', '--title', title, '--timeout', String(flags.timeoutS)]
  if (flags.bus) args.push('--bus', flags.bus)
  if (!flags.async) args.push('--wait')
  const res = await runRelay(args, JSON.stringify({ argv: flags.argv }))
  if (res.spawnError || !res.env) {
    const why = res.spawnError ? `运行不了中转命令 ${relayCommand().join(' ')}：${res.spawnError}` : `中转命令没有输出信封（退出码 ${res.code}）`
    return write(errorEnvelope(flags.argv, 'ERROR', why, '安装 relay，或用环境变量 CATBUS_RELAY 指定它，见 docs/fork/remote.md', { stderr: res.stderr.slice(-1000) }))
  }
  if (flags.async && res.env.ok) {
    return write({ ok: true, platform: null, endpoint: null, resource: 'remote', action: 'submit', account: null, data: { task: res.env.task, task_id: res.env.task_id, url: res.env.url, state: res.env.state }, page: null, error: null })
  }
  return write(toCatbus(flags.argv, res.env))
}
