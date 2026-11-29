import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { relayCommand, runRemote, splitRemoteFlags, toCatbus } from '../../src/agent/remote/client.js'
import { remoteExec } from '../../src/agent/remote/exec.js'
import { checkArgv, parsePolicy, type RemotePolicy } from '../../src/agent/remote/policy.js'
import type { Envelope, Runner } from '../../src/agent/runner.js'

// fork（anything-cli）：远程任务的 catbus 一侧（docs/fork/remote.md）。中转本身在独立的 relay 项目里，
// 这里用一个假的 relay 命令（node 脚本）代替它。

const okEnvelope = (argv: string[]): Envelope => ({ ok: true, platform: argv[0]!, endpoint: 'web', resource: argv[1]!, action: argv[2]!, account: 'default', data: [{ id: '1' }], page: null, error: null })

let dir: string
const env = { ...process.env }

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'catbus-remote-'))
  process.env.CATBUS_HOME = dir
})

afterEach(async () => {
  process.env = { ...env }
  vi.restoreAllMocks()
  await rm(dir, { recursive: true, force: true })
})

/** 假的 relay：把收到的 argv 和 stdin 记到文件里，按 mode 交回信封。 */
async function fakeRelay(mode: 'ok' | 'rejected' | 'timeout' | 'garbage') {
  const script = join(dir, 'relay.mjs')
  const log = join(dir, 'relay.json')
  await writeFile(
    script,
    `import { writeFileSync } from 'node:fs'
let s = ''
process.stdin.on('data', (d) => (s += d)).on('end', () => {
  const args = process.argv.slice(2)
  writeFileSync(${JSON.stringify(log)}, JSON.stringify({ args, stdin: s }))
  const input = JSON.parse(s)
  const base = { ok: true, action: 'submit', task: 'gh:a/bus#1', task_id: 't_abcdefgh', url: 'https://github.com/a/bus/issues/1', state: 'completed', exit_code: 0, output: null, message: null, error: null }
  const mode = ${JSON.stringify(mode)}
  if (mode === 'garbage') return process.stdout.write('not json')
  if (mode === 'timeout') return process.stdout.write(JSON.stringify({ ...base, ok: false, state: 'submitted', error: { code: 'TIMEOUT', message: '等了 300 秒', hint: 'relay get gh:a/bus#1' } }))
  if (mode === 'rejected') return process.stdout.write(JSON.stringify({ ...base, state: 'rejected', exit_code: null, message: '这个 worker 没有 kind 为 catbus 的执行器' }))
  if (!args.includes('--wait')) return process.stdout.write(JSON.stringify({ ...base, state: 'submitted' }))
  const [p, r, a] = input.argv
  process.stdout.write(JSON.stringify({ ...base, state: 'failed', exit_code: 5, output: { ok: false, platform: p, endpoint: 'web', resource: r, action: a, account: 'default', data: null, page: null, error: { code: 'RISK_CONTROL', message: '需要验证', hint: null, detail: null } } }))
})
`,
  )
  process.env.CATBUS_RELAY = JSON.stringify([process.execPath, script])
  return async () => JSON.parse(await (await import('node:fs/promises')).readFile(log, 'utf8')) as { args: string[]; stdin: string }
}

function captureStdout() {
  const out: string[] = []
  vi.spyOn(process.stdout, 'write').mockImplementation((s) => (out.push(String(s)), true))
  return () => JSON.parse(out.pop()!)
}

describe('白名单', () => {
  const no = (argv: string[], re: RegExp, p?: RemotePolicy) => expect(() => checkArgv(argv, p)).toThrow(re)

  it('读取类命令可以，平台别名也行', () => {
    expect(checkArgv(['xhs', 'item', 'search', '猫', '--limit', '20']).command).toBe('item search')
    expect(checkArgv(['bili', 'item', 'get', 'BV1xx411c7mD', '-a', 'work']).platform).toBe('bilibili')
    expect(checkArgv(['-a', 'work', 'xhs', 'item', 'search', '猫']).platform).toBe('xhs')
  })

  it('写操作、登录、长连接、改环境的选项都不行', () => {
    no(['xhs', 'item', 'publish', '--title', 'x'], /读取类/)
    no(['xhs', 'comment', 'add', 'x', 'y'], /读取类/)
    no(['xhs', 'auth', 'login'], /读取类/)
    no(['bilibili', 'live', 'listen', '1'], /长连接/)
    no(['xhs', 'item', 'search', '猫', '--proxy', 'http://evil'], /--proxy/)
    no(['xhs', 'item', 'search', '猫', '-y'], /--yes/)
    no(['xhs', 'item', 'search', '猫', '-o', 'jsonl'], /--output/)
    no(['xhs', 'item', 'search', '猫', '--raw'], /--raw/)
    no(['xhs', 'item', 'search', '猫', '--all'], /--all/)
    no(['xhs', 'item', 'search', '猫', '--limit', '1000'], /200/)
    no(['version'], /平台命令/)
    no(['nope', 'item', 'get', '1'], /未知的平台/)
  })

  it('本机策略可以收窄平台、命令和账号，可以打开 raw', () => {
    const p = parsePolicy(JSON.stringify({ allow: ['xhs item search', 'bilibili'], accounts: ['default'], raw: true, max_limit: 50 }))
    expect(checkArgv(['xhs', 'item', 'search', '猫', '--raw'], p).command).toBe('item search')
    expect(checkArgv(['bilibili', 'item', 'get', 'BV1xx411c7mD'], p).command).toBe('item get')
    no(['xhs', 'item', 'get', 'x'], /允许列表/, p)
    no(['xhs', 'item', 'search', '猫', '-a', 'work'], /账号/, p)
    no(['xhs', 'item', 'search', '猫', '--limit', '60'], /50/, p)
    expect(() => parsePolicy('{"alow": []}')).toThrow(/不认识/)
  })
})

describe('执行端 remote-exec', () => {
  const runner = (calls: string[][]): Runner => async (argv) => (calls.push(argv), { envelope: okEnvelope(argv), code: 0, stderr: '', ms: 1 })

  it('按本机策略检查后执行 catbus，交回原样的信封', async () => {
    const calls: string[][] = []
    const r = await remoteExec(JSON.stringify({ argv: ['xhs', 'item', 'search', '猫'] }), { runner: runner(calls), policy: parsePolicy(null) })
    expect(calls).toEqual([['xhs', 'item', 'search', '猫']])
    expect(r).toEqual({ envelope: okEnvelope(['xhs', 'item', 'search']), code: 0 })
  })

  it('策略外的命令不执行，报 UNSUPPORTED；input 不对报 USAGE', async () => {
    const calls: string[][] = []
    const policy = parsePolicy(JSON.stringify({ allow: ['bilibili'] }))
    const r = await remoteExec(JSON.stringify({ argv: ['xhs', 'item', 'search', '猫'] }), { runner: runner(calls), policy })
    expect(calls).toEqual([])
    expect(r.code).toBe(2)
    expect(r.envelope.error).toMatchObject({ code: 'UNSUPPORTED' })
    expect((await remoteExec('{"cmd":"rm"}', { runner: runner(calls), policy })).envelope.error?.code).toBe('USAGE')
    expect((await remoteExec(JSON.stringify({ argv: ['xhs', 'item', 'publish'] }), { runner: runner(calls), policy: parsePolicy(null) })).envelope.error?.code).toBe('UNSUPPORTED')
  })
})

describe('--remote（提交方）', () => {
  it('splitRemoteFlags 只拿走 -- 之前的 --remote 选项', () => {
    expect(splitRemoteFlags(['xhs', 'item', 'search', '--remote', 'gh:a/b#mac', '--remote-timeout=60', '--', '--remote'])).toEqual({
      bus: 'gh:a/b#mac',
      timeoutS: 60,
      async: false,
      argv: ['xhs', 'item', 'search', '--', '--remote'],
    })
    expect(splitRemoteFlags(['--remote', 'xhs', 'item', 'get', '1']).bus).toBeUndefined()
  })

  it('CATBUS_RELAY 可以是命令或 JSON 数组', () => {
    delete process.env.CATBUS_RELAY
    expect(relayCommand()).toEqual(['relay'])
    process.env.CATBUS_RELAY = 'node /opt/relay/src/cli.ts'
    expect(relayCommand()).toEqual(['node', '/opt/relay/src/cli.ts'])
    process.env.CATBUS_RELAY = '["node","/a b/cli.ts"]'
    expect(relayCommand()).toEqual(['node', '/a b/cli.ts'])
  })

  it('交给 relay 提交并等待，stdout 是执行端原样的信封，退出码一致', async () => {
    const seen = await fakeRelay('ok')
    const last = captureStdout()
    expect(await runRemote(['xhs', 'item', 'search', '猫', '--remote', 'gh:a/bus#mac', '--remote-timeout', '60'])).toBe(5)
    expect(last()).toMatchObject({ ok: false, platform: 'xhs', error: { code: 'RISK_CONTROL' } })
    const { args, stdin } = await seen()
    expect(JSON.parse(stdin)).toEqual({ argv: ['xhs', 'item', 'search', '猫'] })
    expect(args).toEqual(['submit', '--kind', 'catbus', '--input', '-', '--title', 'catbus xhs item search', '--timeout', '60', '--bus', 'gh:a/bus#mac', '--wait'])
  })

  it('--remote-async 立即返回任务', async () => {
    await fakeRelay('ok')
    const last = captureStdout()
    expect(await runRemote(['xhs', 'item', 'search', '猫', '--remote', '--remote-async'])).toBe(0)
    expect(last()).toMatchObject({ ok: true, resource: 'remote', action: 'submit', data: { task: 'gh:a/bus#1', state: 'submitted' } })
  })

  it('白名单外的命令在提交前就报错，不调用 relay', async () => {
    const seen = await fakeRelay('ok')
    const last = captureStdout()
    expect(await runRemote(['xhs', 'item', 'publish', '--title', 'x', '--remote'])).toBe(2)
    expect(last().error.code).toBe('UNSUPPORTED')
    await expect(seen()).rejects.toThrow()
  })

  it('relay 的拒绝、超时、坏输出、找不到命令都变成 catbus 的错误信封', async () => {
    const last = captureStdout()
    await fakeRelay('rejected')
    expect(await runRemote(['xhs', 'item', 'search', '猫', '--remote'])).toBe(2)
    expect(last().error).toMatchObject({ code: 'UNSUPPORTED', message: expect.stringMatching(/没有 kind 为 catbus/) })
    await fakeRelay('timeout')
    expect(await runRemote(['xhs', 'item', 'search', '猫', '--remote'])).toBe(6)
    expect(last().error).toMatchObject({ code: 'NETWORK', hint: 'relay get gh:a/bus#1' })
    await fakeRelay('garbage')
    expect(await runRemote(['xhs', 'item', 'search', '猫', '--remote'])).toBe(1)
    expect(last().error.message).toMatch(/没有输出信封/)
    process.env.CATBUS_RELAY = join(dir, 'no-such-relay')
    expect(await runRemote(['xhs', 'item', 'search', '猫', '--remote'])).toBe(1)
    expect(last().error).toMatchObject({ code: 'ERROR', hint: expect.stringMatching(/CATBUS_RELAY/) })
  })

  it('toCatbus：AUTH → AUTH_REQUIRED', () => {
    const env = toCatbus(['xhs', 'item', 'search'], { ok: false, task: null, task_id: null, url: null, state: null, exit_code: null, output: null, message: null, error: { code: 'AUTH', message: 'token 无效', hint: null } } as never)
    expect(env.error?.code).toBe('AUTH_REQUIRED')
  })
})
