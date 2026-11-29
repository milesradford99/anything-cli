import { PassThrough } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildCatalog, findEntry, inputSchema, toArgv } from '../../src/agent/catalog.js'
import * as guard from '../../src/agent/guard.js'
import { McpServer } from '../../src/agent/mcp.js'
import type { Envelope, Runner } from '../../src/agent/runner.js'
import { createTools, fit } from '../../src/agent/tools.js'
import { CatbusError } from '../../src/core/errors.js'
import { describeOption } from '../../src/core/options.js'
import { cli, useTempHome } from '../helpers.js'

// fork（anything-cli）：命令目录、MCP 工具与 stdio 服务。

const ok = (data: unknown): Envelope => ({ ok: true, platform: 'x', endpoint: 'web', resource: 'r', action: 'a', account: 'default', data, page: null, error: null })

function fakeRunner(reply: (argv: string[]) => Envelope = () => ok([])) {
  const calls: { argv: string[]; stream: boolean }[] = []
  const runner: Runner = async (argv, o) => {
    calls.push({ argv, stream: o.stream === true })
    return { envelope: reply(argv), code: 0, stderr: '', ms: 1 }
  }
  return { calls, runner }
}

const parse = (r: { content: { text: string }[] }) => JSON.parse(r.content[0]!.text)

describe('命令目录', () => {
  const catalog = buildCatalog()

  it('工具名唯一、符合 MCP 的命名规则；交互登录和登出不交给 Agent', () => {
    const names = catalog.map((e) => e.name)
    expect(new Set(names).size).toBe(names.length)
    for (const n of names) expect(n).toMatch(/^[a-zA-Z0-9_-]{1,64}$/)
    expect(names).not.toContain('xhs_auth_login')
    expect(names).not.toContain('xhs_auth_logout')
    expect(names).toContain('xhs_item_search')
    expect(catalog.every((e) => e.command.status === 'implemented')).toBe(true)
  })

  it('只读筛选：读取类动作和监听；需要确认的不算只读', () => {
    const ro = buildCatalog({ readOnly: true })
    expect(ro.length).toBeGreaterThan(100)
    expect(ro.length).toBeLessThan(catalog.length)
    expect(ro.every((e) => !e.destructive)).toBe(true)
    expect(ro.map((e) => e.name)).toContain('bilibili_live_listen')
    expect(ro.map((e) => e.name)).not.toContain('bilibili_item_coin')
  })

  it('按平台筛选，接受别名', () => {
    const only = buildCatalog({ platforms: ['bili', 'xiaohongshu'] })
    expect(new Set(only.map((e) => e.platform.id))).toEqual(new Set(['bilibili', 'xhs']))
  })

  it('toArgv：输出固定 json，位置参数放在 -- 之后，布尔 / 数组 / 数字选项', () => {
    const e = findEntry(catalog, 'xhs', 'item publish')!
    expect(toArgv(e, { title: 't', image: ['a.png', 'b.png'], original: true, aiGenerated: false, account: 'work' })).toEqual([
      'xhs', 'item', 'publish', '-o', 'json', '-a', 'work', '--title=t', '--image=a.png', '--image=b.png', '--original',
    ])
    const s = findEntry(catalog, 'bilibili', 'item search')!
    expect(toArgv(s, { keyword: '-猫', limit: 5, fields: 'id,url', dry_run: true })).toEqual([
      'bilibili', 'item', 'search', '-o', 'json', '--fields', 'id,url', '--dry-run', '--limit=5', '--', '-猫',
    ])
    expect(() => toArgv(s, { nope: 1 })).toThrow(/没有参数 nope/)
  })

  it('危险操作只有 yes=true 时才带 -y；非危险命令忽略 yes', () => {
    const coin = findEntry(catalog, 'bilibili', 'item coin')!
    expect(coin.destructive).toBe(true)
    expect(inputSchema(coin).properties!.yes).toBeDefined()
    expect(toArgv(coin, { item: 'BV1', yes: true })).toContain('-y')
    const get = findEntry(catalog, 'bilibili', 'item get')!
    expect(inputSchema(get).properties!.yes).toBeUndefined()
    expect(toArgv(get, { item: 'BV1', yes: true })).not.toContain('-y')
  })

  it('长连接命令默认带 --duration=30s', () => {
    const e = findEntry(catalog, 'bilibili', 'live listen')!
    expect(toArgv(e, { room: '1' })).toContain('--duration=30s')
  })

  it('每个工具的参数都能被 catbus 正确解析：只给必填项时不报参数错误', async () => {
    // --dry-run 只做参数校验和本地登录态检查：没登录时报 AUTH_REQUIRED，说明参数本身已经通过
    const failures: string[] = []
    for (const e of catalog) {
      const schema = inputSchema(e)
      const input: Record<string, unknown> = { dry_run: true }
      for (const name of schema.required ?? []) {
        const a = e.command.args.find((x) => x.name === name)
        if (a) input[name] = name === 'item' || name === 'user' ? 'https://example.com/x' : 'abc'
        else {
          const key = Object.entries(e.renamed).find(([, v]) => v === name)?.[0] ?? name
          const info = describeOption(e.command.options[key]!)
          input[name] = info.values?.[0] ?? (info.kind === 'number' ? 1 : info.kind === 'boolean' ? true : info.kind === 'array' ? ['abc'] : 'abc')
        }
      }
      const r = await cli(...toArgv(e, input))
      const code = r.env?.error?.code
      // check() 这样的跨参数约束（例如发布至少要有正文或图片）不在 JSON Schema 里表达，单独列出
      if (code === 'USAGE' && !/至少|需要|一起用|要和|只能|必须|缺少/.test(r.env.error.message)) failures.push(`${e.name}: ${r.env.error.message}`)
      if (!r.env) failures.push(`${e.name}: 没有信封 ${r.stdout.slice(0, 200)}`)
    }
    expect(failures).toEqual([])
  })
})

describe('MCP 工具', () => {
  useTempHome()

  it('compact：5 个通用工具，查平台 → 查命令 → 运行', async () => {
    const { calls, runner } = fakeRunner()
    const tools = createTools({ runner })
    expect(tools.map((t) => t.name)).toEqual(['catbus_platforms', 'catbus_describe', 'catbus_run', 'catbus_accounts', 'catbus_guard'])
    const byName = new Map(tools.map((t) => [t.name, t]))

    const all = parse(await byName.get('catbus_platforms')!.call({}))
    expect(all.data.map((p: { id: string }) => p.id)).toContain('xhs')
    const xhs = parse(await byName.get('catbus_platforms')!.call({ platform: 'rednote' }))
    expect(xhs.data.commands.map((c: { command: string }) => c.command)).toContain('item search')

    const d = parse(await byName.get('catbus_describe')!.call({ platform: 'xhs', command: 'item_search' }))
    expect(d.data.tool).toBe('xhs_item_search')
    expect(d.data.input_schema.required).toEqual(['keyword'])

    const r = await byName.get('catbus_run')!.call({ platform: 'xhs', command: 'item search', args: ['猫'], options: { limit: 3, 'some-flag': undefined }, fields: 'id' })
    expect(r.isError).toBeUndefined()
    expect(calls[0]!.argv).toEqual(['xhs', 'item', 'search', '-o', 'json', '--fields', 'id', '--limit=3', '--', '猫'])

    await byName.get('catbus_run')!.call({ platform: 'bilibili', command: 'comment replies', args: { item: 'BV1', comment: '9' } })
    expect(calls[1]!.argv.slice(-3)).toEqual(['--', 'BV1', '9'])

    // 登录 / 登出不交给 Agent：说明原因，并给出让用户在终端运行的命令
    const login = await byName.get('catbus_run')!.call({ platform: 'rednote', command: 'auth login' })
    expect(login.isError).toBe(true)
    expect(parse(login).error).toMatchObject({ code: 'USAGE', hint: '请用户在终端运行：catbus xhs auth login' })
    expect(parse(login).error.message).toContain('终端')

    const bad = await byName.get('catbus_run')!.call({ platform: 'xhs', command: 'item nope' })
    expect(bad.isError).toBe(true)
    expect(parse(bad).error.code).toBe('USAGE')
    expect(calls.length).toBe(2)
  })

  it('full：每条命令一个工具，带只读 / 危险提示', async () => {
    const { calls, runner } = fakeRunner()
    const tools = createTools({ mode: 'full', platforms: ['bilibili'], runner })
    const coin = tools.find((t) => t.name === 'bilibili_item_coin')!
    expect(coin.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true })
    expect(tools.find((t) => t.name === 'bilibili_item_get')!.annotations.readOnlyHint).toBe(true)
    await tools.find((t) => t.name === 'bilibili_item_get')!.call({ item: 'BV1xx' })
    expect(calls[0]!.argv).toEqual(['bilibili', 'item', 'get', '-o', 'json', '--', 'BV1xx'])
  })

  it('只读模式：写命令不在目录里，catbus_run 也拒绝', async () => {
    const { calls, runner } = fakeRunner()
    const tools = createTools({ mode: 'both', readOnly: true, runner })
    expect(tools.some((t) => t.name === 'xhs_item_publish')).toBe(false)
    const run = tools.find((t) => t.name === 'catbus_run')!
    const r = await run.call({ platform: 'xhs', command: 'item publish', options: { text: 'x' } })
    expect(parse(r).error.message).toContain('只读模式')
    expect(calls.length).toBe(0)
  })

  it('长连接：按 jsonl 收集，duration 最长 5 分钟', async () => {
    const { calls, runner } = fakeRunner()
    const run = createTools({ runner }).find((t) => t.name === 'catbus_run')!
    await run.call({ platform: 'bilibili', command: 'live listen', args: ['1'], options: { duration: '10s' } })
    expect(calls[0]).toMatchObject({ stream: true })
    expect(calls[0]!.argv).toContain('--duration=10s')
    const r = await run.call({ platform: 'bilibili', command: 'live listen', args: ['1'], options: { duration: '1h' } })
    expect(parse(r).error.message).toContain('最长 5 分钟')
    expect(calls.length).toBe(1)
  })

  it('冷却中的平台不起子进程', async () => {
    const prev = process.env.CATBUS_GUARD
    process.env.CATBUS_GUARD = 'on'
    try {
      await guard.after('xhs', { key: 'item search', resource: 'item' }, new CatbusError('RISK_CONTROL', '验证', { detail: { kind: 'captcha' } }))
      const { calls, runner } = fakeRunner()
      const tools = createTools({ runner })
      const r = await tools.find((t) => t.name === 'catbus_run')!.call({ platform: 'xhs', command: 'item search', args: ['猫'] })
      expect(r.isError).toBe(true)
      expect(parse(r).error).toMatchObject({ code: 'RISK_CONTROL', detail: { cooldown: true } })
      expect(calls.length).toBe(0)
      // auth 命令不受冷却限制（与子进程里的 guard 一致）：完成验证后要能查登录态
      const st = await tools.find((t) => t.name === 'catbus_run')!.call({ platform: 'xhs', command: 'auth status' })
      expect(st.isError).toBeUndefined()
      expect(calls.map((c) => c.argv.slice(0, 3))).toEqual([['xhs', 'auth', 'status']])
      const g = parse(await tools.find((t) => t.name === 'catbus_guard')!.call({}))
      expect(g.data.platforms[0]).toMatchObject({ platform: 'xhs', cooling: true })
    } finally {
      if (prev === undefined) delete process.env.CATBUS_GUARD
      else process.env.CATBUS_GUARD = prev
    }
  })

  it('同一平台的调用排队执行，不同平台并行', async () => {
    const log: string[] = []
    const runner: Runner = async (argv) => {
      log.push(`start ${argv[0]}`)
      await new Promise((r) => setTimeout(r, 30))
      log.push(`end ${argv[0]}`)
      return { envelope: ok(null), code: 0, stderr: '', ms: 30 }
    }
    const run = createTools({ runner }).find((t) => t.name === 'catbus_run')!
    await Promise.all([
      run.call({ platform: 'xhs', command: 'item get', args: ['https://x'] }),
      run.call({ platform: 'xhs', command: 'item get', args: ['https://y'] }),
      run.call({ platform: 'bilibili', command: 'item get', args: ['BV1'] }),
    ])
    expect(log.slice(0, 2).sort()).toEqual(['start bilibili', 'start xhs'])
    expect(log.indexOf('end xhs')).toBeLessThan(log.lastIndexOf('start xhs'))
  })

  it('fit：结果太大时截掉列表尾部并标出', () => {
    const env = ok(Array.from({ length: 100 }, (_, i) => ({ id: String(i), text: 'x'.repeat(100) })))
    const small = fit(env, 2000)
    expect(JSON.stringify(small).length).toBeLessThanOrEqual(2000)
    expect(small.truncated).toEqual({ total: 100, returned: (small.data as unknown[]).length })
    expect(fit(env, 10_000_000)).toBe(env)
  })
})

describe('MCP 协议（stdio）', () => {
  const tools = createTools({ runner: fakeRunner(() => ok({ id: '1' })).runner })

  it('initialize / ping / tools/list / 未知方法 / 通知', async () => {
    const s = new McpServer({ tools, version: '9.9.9' })
    const init = (await s.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })) as any
    expect(init.result).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'catbus', version: '9.9.9' } })
    const old = (await s.handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } })) as any
    expect(old.result.protocolVersion).toBe('2025-11-25')
    expect(await s.handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()
    expect(await s.handle({ jsonrpc: '2.0', id: 3, method: 'ping' })).toEqual({ jsonrpc: '2.0', id: 3, result: {} })
    const list = (await s.handle({ jsonrpc: '2.0', id: 4, method: 'tools/list' })) as any
    expect(list.result.tools).toHaveLength(5)
    for (const t of list.result.tools) expect(t.inputSchema.type).toBe('object')
    expect(((await s.handle({ jsonrpc: '2.0', id: 5, method: 'nope' })) as any).error.code).toBe(-32601)
    expect(((await s.handle({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'nope' } })) as any).error.code).toBe(-32602)
  })

  it('serve：逐行读写，解析失败回 -32700，tools/call 返回信封', async () => {
    const input = new PassThrough()
    const output = new PassThrough()
    const lines: any[] = []
    output.on('data', (b: Buffer) => b.toString().split('\n').filter(Boolean).forEach((l) => lines.push(JSON.parse(l))))
    const done = new McpServer({ tools }).serve(input, output)
    input.write('not json\n')
    input.write(JSON.stringify({ jsonrpc: '2.0', id: 'a', method: 'tools/call', params: { name: 'catbus_run', arguments: { platform: 'bili', command: 'item get', args: ['BV1'] } } }) + '\n')
    input.end()
    await done
    expect(lines[0].error.code).toBe(-32700)
    const call = lines.find((l) => l.id === 'a')
    expect(call.result.structuredContent).toMatchObject({ ok: true, data: { id: '1' } })
  })
})

describe('MCP 工具的取值来自注册表', () => {
  beforeEach(() => {})
  afterEach(() => {})
  it('枚举选项在 JSON Schema 里是 enum', () => {
    const e = findEntry(buildCatalog(), 'douyin', 'item search')!
    const s = inputSchema(e).properties!
    expect(s.length).toMatchObject({ enum: ['all', 'short', 'medium', 'long'] })
  })
})
