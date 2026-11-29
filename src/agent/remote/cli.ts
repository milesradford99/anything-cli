import { hostname } from 'node:os'
import { parseArgs } from 'node:util'
import { buildCatalog } from '../catalog.js'
import { initBus, Worker } from './bus.js'
import { getRemote, runRemote } from './client.js'
import { GitHub, parseBus, resolveToken } from './github.js'
import { checkArgv, loadPolicy, matchAllow, policyFile } from './policy.js'
import { checkKey, generateKey, RemoteError } from './task.js'

// fork（anything-cli）：catbus-agent remote … 与 catbus-agent worker 的命令行。

type Print = (resource: string, action: string | null, data: unknown, error?: { code: string; message: string; hint?: string | null } | null) => number

const fail = (print: Print, resource: string, action: string | null, e: unknown) => {
  const err = e instanceof RemoteError ? e : new RemoteError('ERROR', e instanceof Error ? e.message : String(e))
  return print(resource, action, null, { code: err.code === 'REJECTED' ? 'UNSUPPORTED' : err.code, message: err.message, hint: err.hint })
}

async function gh(spec: string | undefined) {
  const bus = parseBus(spec)
  const token = await resolveToken()
  if (!token) throw new RemoteError('AUTH_REQUIRED', '没有 GitHub token：设置 CATBUS_REMOTE_TOKEN，或先 gh auth login', 'docs/fork/remote.md')
  return { bus, client: new GitHub(bus.owner, bus.repo, token) }
}

export async function remoteCommand(rest: string[], print: Print): Promise<number> {
  const [action, ...args] = rest
  try {
    switch (action) {
      case 'keygen':
        return print('remote', 'keygen', { key: generateKey(), env: 'CATBUS_REMOTE_KEY' })
      case 'init': {
        const { values } = parseArgs({ args, options: { bus: { type: 'string' }, target: { type: 'string' } }, strict: true })
        const { bus, client } = await gh(values.bus)
        return print('remote', 'init', await initBus(client, values.target ?? bus.target))
      }
      case 'run':
        // 选项与 catbus --remote 相同：--remote gh:<owner>/<repo>、--remote-timeout、--remote-async
        return await runRemote(args)
      case 'get': {
        const { values, positionals } = parseArgs({ args, options: { bus: { type: 'string' } }, strict: true, allowPositionals: true })
        if (positionals.length !== 1) throw new RemoteError('USAGE', '用法：catbus-agent remote get <gh:owner/repo#号>')
        return await getRemote(positionals[0]!, values.bus)
      }
      case 'check': {
        // 本机检查一条命令能不能远程执行（按本机策略）
        const policy = await loadPolicy()
        const c = checkArgv(args[0] === '--' ? args.slice(1) : args, policy)
        return print('remote', 'check', { allowed: true, platform: c.platform, command: c.command })
      }
      case 'policy': {
        const policy = await loadPolicy()
        const allowed = buildCatalog({ readOnly: true })
          .filter((e) => !e.command.stream)
          .filter((e) => !policy.allow || policy.allow.some((p) => matchAllow(p, e.platform.id, e.command.resource, e.command.action)))
          .map((e) => `${e.platform.id} ${e.command.key}`)
        return print('remote', 'policy', { file: policyFile(), policy, commands: allowed.length, allowed })
      }
    }
    return print('remote', action ?? null, null, { code: 'USAGE', message: `未知的子命令：remote ${action ?? ''}`.trim(), hint: 'catbus-agent remote keygen | init | run | get | check | policy' })
  } catch (e) {
    return fail(print, 'remote', action ?? null, e)
  }
}

export async function workerCommand(args: string[], print: Print): Promise<number> {
  try {
    const { values } = parseArgs({
      args,
      options: { bus: { type: 'string' }, target: { type: 'string' }, name: { type: 'string' }, interval: { type: 'string' }, timeout: { type: 'string' }, once: { type: 'boolean' } },
      strict: true,
    })
    const key = checkKey(process.env.CATBUS_REMOTE_KEY)
    const { bus, client } = await gh(values.bus)
    const target = values.target ?? bus.target
    if (target != null && !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(target)) throw new RemoteError('USAGE', `--target 只能用小写字母、数字、_ 和 -：${target}`)
    const interval = Number(values.interval ?? 15)
    const timeout = Number(values.timeout ?? 300)
    if (!(interval >= 5)) throw new RemoteError('USAGE', '--interval 至少 5 秒')
    if (!(timeout > 0)) throw new RemoteError('USAGE', '--timeout 需要一个正数（秒）')
    const info = await client.repoInfo()
    if (!info.private) throw new RemoteError('USAGE', `${info.full_name} 是公开仓库，不能当总线`, '新建一个私有仓库，见 docs/fork/remote.md')
    const policy = await loadPolicy()
    const worker = new Worker(client, key, policy, { target, name: values.name ?? target ?? hostname(), timeoutMs: timeout * 1000 })
    const ac = new AbortController()
    for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, () => ac.abort())
    process.stderr.write(
      `[catbus-agent] worker 已启动：总线 ${info.full_name}${target ? `，target ${target}` : ''}，每 ${interval} 秒检查一次；发起人只认 ${(policy.authors ?? [bus.owner]).join('、')}；策略 ${policyFile()}\n`,
    )
    await worker.run({ intervalMs: interval * 1000, signal: ac.signal, once: values.once })
    return print('worker', null, { stopped: true })
  } catch (e) {
    return fail(print, 'worker', null, e)
  }
}
