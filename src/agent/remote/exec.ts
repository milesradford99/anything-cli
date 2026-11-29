import type { Envelope, Runner } from '../runner.js'
import { exitCode } from './client.js'
import { checkArgv, loadPolicy, type RemotePolicy, RemoteError } from './policy.js'

// fork（anything-cli）：执行端。`catbus-agent remote-exec` 是 relay worker 的一个执行器：
//   stdin：任务的 input，即 {"argv": [...]}；
//   stdout：catbus 的信封（原样）；退出码与 catbus 一致。
// 中转那一层（签名、发起人、过期、重放）由 relay 负责；这里按本机策略检查命令，再在子进程里执行 catbus。

export async function remoteExec(stdin: string, deps: { runner?: Runner; policy?: RemotePolicy; timeoutMs?: number } = {}): Promise<{ envelope: Envelope; code: number }> {
  let argv: string[]
  const fail = (code: string, message: string, hint: string | null = null, a: string[] = []) => {
    const [platform = null, resource = null, action = null] = a.filter((x) => !x.startsWith('-'))
    const envelope: Envelope = { ok: false, platform, endpoint: null, resource, action, account: null, data: null, page: null, error: { code, message, hint, detail: null } }
    return { envelope, code: exitCode(envelope) }
  }
  try {
    const input = JSON.parse(stdin) as { argv?: unknown }
    if (!input || !Array.isArray(input.argv) || !input.argv.every((s) => typeof s === 'string')) throw new Error('缺少 argv')
    argv = input.argv as string[]
  } catch (e) {
    return fail('USAGE', `任务的 input 应为 {"argv": [...]}：${(e as Error).message}`)
  }
  try {
    checkArgv(argv, deps.policy ?? (await loadPolicy()))
  } catch (e) {
    const err = e as RemoteError
    return fail(err.code ?? 'UNSUPPORTED', err.message, err.hint ?? null, argv)
  }
  const runner = deps.runner ?? (await import('../runner.js')).spawnRunner
  const run = await runner(argv, { timeout: deps.timeoutMs ?? 280_000 })
  return { envelope: run.envelope, code: run.code ?? exitCode(run.envelope) }
}
