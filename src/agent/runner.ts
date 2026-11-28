import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PACKAGE_ROOT } from '../core/paths.js'

// fork（anything-cli）：在子进程里运行一次 catbus，拿回信封。
//
// 为什么用子进程而不是进程内调用：
//   - 只依赖 catbus 的公开契约（argv + stdout 上的 JSON 信封，AGENTS 6.1），上游怎么改 dispatch 都不用跟着改；
//   - 一次调用卡死或崩溃不会拖垮 MCP 服务，超时可以直接结束进程；
//   - 子进程的 stdin 是空的，登录流程走非交互分支，不会和 MCP 的 stdio 抢输入。
// 代价是每次调用多一次 Node 启动（catbus 的命令懒加载，version 约 100ms 量级，见 scripts/agent/bench-startup.mjs）。

export interface Envelope {
  ok: boolean
  platform: string | null
  endpoint: string | null
  resource: string | null
  action: string | null
  account: string | null
  data: unknown
  page: { cursor: string | null; has_more: boolean } | null
  error: { code: string; message: string; hint: string | null; detail: unknown } | null
}

export interface RunOptions {
  /** 超时（毫秒）。 */
  timeout: number
  /** 长连接命令：stdout 是 jsonl，摘要信封在 stderr 最后一行。 */
  stream?: boolean
  signal?: AbortSignal
  env?: NodeJS.ProcessEnv
}

export interface RunResult {
  envelope: Envelope
  code: number | null
  stderr: string
  ms: number
}

export type Runner = (argv: string[], options: RunOptions) => Promise<RunResult>

/** catbus 的入口：CATBUS_BIN > 与本文件同一份编译输出里的 cli/main.js > 包里的 dist/cli/main.js。 */
export function catbusBin(): string {
  if (process.env.CATBUS_BIN) return process.env.CATBUS_BIN
  const sibling = fileURLToPath(new URL('../cli/main.js', import.meta.url))
  return existsSync(sibling) ? sibling : join(PACKAGE_ROOT, 'dist', 'cli', 'main.js')
}

function errorEnvelope(argv: string[], code: string, message: string, detail: unknown = null): Envelope {
  return {
    ok: false,
    platform: argv[0] ?? null,
    endpoint: null,
    resource: argv[1] ?? null,
    action: argv[2] ?? null,
    account: null,
    data: null,
    page: null,
    error: { code, message, hint: null, detail },
  }
}

function lastJsonLine(text: string): Envelope | null {
  const lines = text.trim().split('\n').reverse()
  for (const line of lines) {
    const t = line.trim()
    if (!t.startsWith('{')) continue
    try {
      const v = JSON.parse(t)
      if (v && typeof v === 'object' && 'ok' in v) return v as Envelope
    } catch {}
  }
  return null
}

/** 默认的 runner：`node <catbus> ...argv`。 */
export const spawnRunner: Runner = (argv, options) =>
  new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(process.execPath, [catbusBin(), ...argv], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...options.env },
      windowsHide: true,
    })
    const out: Buffer[] = []
    const err: Buffer[] = []
    child.stdout.on('data', (b: Buffer) => out.push(b))
    child.stderr.on('data', (b: Buffer) => err.push(b))
    let killed: 'timeout' | 'cancelled' | null = null
    const kill = (why: 'timeout' | 'cancelled') => {
      if (killed || child.exitCode != null) return
      killed = why
      child.kill('SIGTERM')
      setTimeout(() => child.exitCode == null && child.kill('SIGKILL'), 3000).unref()
    }
    const timer = setTimeout(() => kill('timeout'), options.timeout)
    const onAbort = () => kill('cancelled')
    options.signal?.addEventListener('abort', onAbort, { once: true })
    child.on('error', (e) => {
      clearTimeout(timer)
      resolve({ envelope: errorEnvelope(argv, 'ERROR', `无法启动 catbus：${e.message}`), code: null, stderr: '', ms: Date.now() - started })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
      const stdout = Buffer.concat(out).toString('utf8')
      const stderr = Buffer.concat(err).toString('utf8')
      const ms = Date.now() - started
      let envelope: Envelope | null = null
      if (options.stream) {
        const summary = lastJsonLine(stderr)
        const items: unknown[] = []
        for (const line of stdout.split('\n')) {
          if (!line.trim()) continue
          try {
            items.push(JSON.parse(line))
          } catch {}
        }
        if (summary) envelope = { ...summary, data: items }
      } else {
        try {
          envelope = JSON.parse(stdout) as Envelope
        } catch {
          envelope = null
        }
      }
      if (killed === 'timeout') {
        envelope = {
          ...(envelope ?? errorEnvelope(argv, 'NETWORK', '')),
          ok: false,
          error: { code: 'NETWORK', message: `catbus 在 ${Math.round(options.timeout / 1000)} 秒内没有结束，已终止`, hint: '缩小 limit，或调大 catbus-agent mcp --timeout', detail: { timeout_ms: options.timeout } },
        }
      } else if (killed === 'cancelled') {
        envelope = { ...(envelope ?? errorEnvelope(argv, 'ERROR', '')), ok: false, error: { code: 'ERROR', message: '调用已取消', hint: null, detail: null } }
      } else if (!envelope) {
        envelope = errorEnvelope(argv, 'ERROR', `catbus 没有输出信封（退出码 ${code}）`, { stderr: stderr.slice(-2000) })
      }
      resolve({ envelope, code, stderr, ms })
    })
  })
