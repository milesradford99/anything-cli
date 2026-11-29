import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { auditFile, findResult, INLINE_LIMIT, LABELS, resultEnvelope, submit, Worker } from '../../src/agent/remote/bus.js'
import { getRemote, runRemote, splitRemoteFlags } from '../../src/agent/remote/client.js'
import { GitHub, type HttpRequest, type HttpResponse, parseBus } from '../../src/agent/remote/github.js'
import { checkArgv, DEFAULT_POLICY, parsePolicy, type RemotePolicy } from '../../src/agent/remote/policy.js'
import { block, canonical, RemoteError, signResult, signTask, verifyResult, verifyTask } from '../../src/agent/remote/task.js'
import type { Envelope, Runner } from '../../src/agent/runner.js'

// fork（anything-cli）：远程任务（docs/fork/remote.md）。GitHub 用内存里的假仓库代替，catbus 用假 runner 代替，不联网。

const KEY = 'k'.repeat(43)
const OWNER = 'alice'

interface FakeIssue {
  number: number
  title: string
  body: string
  user: { login: string }
  labels: string[]
  state: 'open' | 'closed'
  comments: Array<{ id: number; body: string; user: { login: string }; created_at: string }>
}

/** 内存里的 GitHub：token 就是登录名。 */
class FakeGitHub {
  issues: FakeIssue[] = []
  files = new Map<string, string>()
  labels = new Set<string>()
  priv = true
  requests: HttpRequest[] = []

  transport = async (req: HttpRequest): Promise<HttpResponse> => {
    this.requests.push(req)
    const login = req.headers.authorization?.replace('Bearer ', '') ?? 'anonymous'
    const url = new URL(req.url)
    const path = url.pathname.replace(`/repos/${OWNER}/bus`, '')
    const body = req.body ? JSON.parse(req.body) : undefined
    const ok = (v: unknown, status = 200): HttpResponse => ({ status, headers: {}, body: typeof v === 'string' ? v : JSON.stringify(v) })
    const view = (i: FakeIssue) => ({ ...i, html_url: `https://github.com/${OWNER}/bus/issues/${i.number}`, labels: i.labels.map((name) => ({ name })) })
    let m: RegExpExecArray | null
    if (req.method === 'GET' && path === '') return ok({ private: this.priv, owner: { login: OWNER }, full_name: `${OWNER}/bus` })
    if (req.method === 'POST' && path === '/labels') {
      if (this.labels.has(body.name)) return ok({ message: 'Validation Failed' }, 422)
      this.labels.add(body.name)
      return ok(body, 201)
    }
    if (req.method === 'POST' && path === '/issues') {
      const issue: FakeIssue = { number: this.issues.length + 1, title: body.title, body: body.body, user: { login }, labels: body.labels, state: 'open', comments: [] }
      this.issues.push(issue)
      return ok(view(issue), 201)
    }
    if (req.method === 'GET' && path === '/issues') {
      const want = (url.searchParams.get('labels') ?? '').split(',').filter(Boolean)
      const state = url.searchParams.get('state') ?? 'open'
      return ok(this.issues.filter((i) => i.state === state && want.every((l) => i.labels.includes(l))).map(view))
    }
    if ((m = /^\/issues\/(\d+)$/.exec(path))) {
      const issue = this.issues[Number(m[1]) - 1]
      if (!issue) return ok({ message: 'Not Found' }, 404)
      if (req.method === 'PATCH') {
        if (body.labels) issue.labels = body.labels
        if (body.state) issue.state = body.state
      }
      return ok(view(issue))
    }
    if ((m = /^\/issues\/(\d+)\/comments$/.exec(path))) {
      const issue = this.issues[Number(m[1]) - 1]!
      if (req.method === 'POST') {
        const c = { id: issue.comments.length + 1, body: body.body, user: { login }, created_at: new Date().toISOString() }
        issue.comments.push(c)
        return ok(c, 201)
      }
      return ok(issue.comments)
    }
    if ((m = /^\/contents\/(.+)$/.exec(path))) {
      const p = decodeURIComponent(m[1]!)
      if (req.method === 'PUT') {
        if (this.files.has(p)) return ok({ message: 'exists' }, 422)
        this.files.set(p, Buffer.from(body.content, 'base64').toString('utf8'))
        return ok({}, 201)
      }
      return this.files.has(p) ? ok(this.files.get(p)!) : ok({ message: 'Not Found' }, 404)
    }
    return ok({ message: `fake: 没有实现 ${req.method} ${path}` }, 500)
  }

  client(login = OWNER) {
    return new GitHub(OWNER, 'bus', login, this.transport)
  }
}

const okEnvelope = (argv: string[], data: unknown = [{ id: '1' }]): Envelope => ({
  ok: true,
  platform: argv[0]!,
  endpoint: 'web',
  resource: argv[1]!,
  action: argv[2]!,
  account: 'default',
  data,
  page: null,
  error: null,
})

function fakeRunner(make: (argv: string[]) => Envelope = (a) => okEnvelope(a)) {
  const calls: string[][] = []
  const runner: Runner = async (argv) => {
    calls.push(argv)
    const envelope = make(argv)
    return { envelope, code: envelope.ok ? 0 : 7, stderr: '', ms: 5 }
  }
  return { runner, calls }
}

let home: string
const env = { ...process.env }

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'catbus-remote-'))
  process.env.CATBUS_HOME = home
  process.env.CATBUS_REMOTE_KEY = KEY
  process.env.CATBUS_REMOTE_TOKEN = OWNER
  delete process.env.CATBUS_REMOTE
  delete process.env.CATBUS_REMOTE_TARGET
})

afterEach(async () => {
  process.env = { ...env }
  vi.restoreAllMocks()
  await rm(home, { recursive: true, force: true })
})

const worker = (fake: FakeGitHub, opts: { policy?: RemotePolicy; target?: string | null; runner?: Runner; key?: string } = {}) =>
  new Worker(fake.client(), opts.key ?? KEY, opts.policy ?? DEFAULT_POLICY, { target: opts.target ?? null, name: 'mac', timeoutMs: 1000, runner: opts.runner ?? fakeRunner().runner, log: () => {} })

describe('任务签名', () => {
  it('签名的任务能校验通过，改任何字段都不行', () => {
    const t = signTask(KEY, { argv: ['xhs', 'item', 'search', '猫'] })
    expect(verifyTask(KEY, t).argv).toEqual(['xhs', 'item', 'search', '猫'])
    expect(() => verifyTask(KEY, { ...t, argv: ['xhs', 'item', 'search', '狗'] })).toThrow(/签名/)
    expect(() => verifyTask('x'.repeat(43), t)).toThrow(/签名/)
    expect(() => verifyTask(KEY, { ...t, extra: 1 })).toThrow(/多余/)
  })

  it('过期、未来时间、超过 24 小时的有效期都拒绝', () => {
    const now = Date.parse('2026-11-29T00:00:00Z')
    const t = signTask(KEY, { argv: ['xhs', 'item', 'search', 'a'], now, ttlMs: 60_000 })
    expect(() => verifyTask(KEY, t, now + 61_000)).toThrow(/过期/)
    expect(() => verifyTask(KEY, t, now - 10 * 60_000)).toThrow(/未来/)
    // signTask 会把有效期截到 24 小时；手工伪造的更长有效期即使签名正确也拒绝
    expect(Date.parse(signTask(KEY, { argv: ['a'], now, ttlMs: 48 * 3600_000 }).expires_at) - now).toBe(24 * 3600_000)
  })

  it('规范 JSON 与键的顺序无关', () => {
    expect(canonical({ b: 1, a: [{ d: 1, c: 2 }] })).toBe(canonical({ a: [{ c: 2, d: 1 }], b: 1 }))
  })

  it('结果的签名不对时不认', () => {
    const r = signResult(KEY, { task_id: 't_abcdefgh', state: 'completed', worker: 'mac', started_at: '', finished_at: '', exit_code: 0, message: null, artifacts: [] })
    expect(verifyResult(KEY, r, 't_abcdefgh').state).toBe('completed')
    expect(() => verifyResult(KEY, { ...r, exit_code: 1 }, 't_abcdefgh')).toThrow(/伪造/)
    expect(() => verifyResult(KEY, r, 't_other0000')).toThrow(/不对应/)
  })
})

describe('白名单', () => {
  const ok = (argv: string[], p?: RemotePolicy) => checkArgv(argv, p)
  const no = (argv: string[], re: RegExp, p?: RemotePolicy) => expect(() => checkArgv(argv, p)).toThrow(re)

  it('读取类命令可以，平台别名也行', () => {
    expect(ok(['xhs', 'item', 'search', '猫', '--limit', '20']).command).toBe('item search')
    expect(ok(['bili', 'item', 'get', 'BV1xx411c7mD', '-a', 'work']).platform).toBe('bilibili')
    expect(ok(['-a', 'work', 'xhs', 'item', 'search', '猫']).platform).toBe('xhs')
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
    no(['xhs', 'item', 'search', '猫', '--remote', 'gh:a/b'], /--remote|无法解析/)
    no(['version'], /平台命令/)
    no(['nope', 'item', 'get', '1'], /未知的平台/)
  })

  it('本机策略可以收窄平台、命令和账号，可以打开 raw', () => {
    const p = parsePolicy(JSON.stringify({ allow: ['xhs item search', 'bilibili'], accounts: ['default'], raw: true, max_limit: 50 }))
    expect(ok(['xhs', 'item', 'search', '猫', '--raw'], p).command).toBe('item search')
    expect(ok(['bilibili', 'item', 'get', 'BV1xx411c7mD'], p).command).toBe('item get')
    no(['xhs', 'item', 'get', 'x'], /允许列表/, p)
    no(['xhs', 'item', 'search', '猫', '-a', 'work'], /账号/, p)
    no(['xhs', 'item', 'search', '猫', '--limit', '60'], /50/, p)
    expect(() => parsePolicy('{"alow": []}')).toThrow(/不认识/)
  })
})

describe('总线与 worker', () => {
  it('提交 → worker 执行 → 交回签名的结果，issue 关闭', async () => {
    const fake = new FakeGitHub()
    const { runner, calls } = fakeRunner()
    const sub = await submit(fake.client(), KEY, ['xhs', 'item', 'search', '猫'])
    expect(fake.issues[0]!.labels).toEqual([LABELS.submitted])
    expect(sub.ref).toBe(`gh:${OWNER}/bus#1`)

    expect(await worker(fake, { runner }).poll()).toBe(1)
    expect(calls).toEqual([['xhs', 'item', 'search', '猫']])
    const issue = fake.issues[0]!
    expect(issue.state).toBe('closed')
    expect(issue.labels).toEqual([LABELS.completed])

    const result = await findResult(fake.client(), KEY, 1, sub.task.id)
    expect(result?.state).toBe('completed')
    const envelope = await resultEnvelope(fake.client(), result!, sub.task)
    expect(envelope).toEqual(okEnvelope(['xhs', 'item', 'search']))

    const audit = (await readFile(auditFile(), 'utf8')).trim().split('\n').map((l) => JSON.parse(l))
    expect(audit).toMatchObject([{ task: sub.task.id, state: 'completed', exit_code: 0 }])
    // 再轮询一次不会重复执行
    expect(await worker(fake, { runner }).poll()).toBe(0)
  })

  it('不是允许的发起人开的 issue 不碰', async () => {
    const fake = new FakeGitHub()
    const { runner, calls } = fakeRunner()
    await submit(fake.client('mallory'), KEY, ['xhs', 'item', 'search', '猫'])
    expect(await worker(fake, { runner }).poll()).toBe(0)
    expect(calls).toEqual([])
    expect(fake.issues[0]!.labels).toEqual([LABELS.submitted])
    expect(fake.issues[0]!.comments).toEqual([])
  })

  it('签名不对、白名单外、重放的任务被拒绝，不执行', async () => {
    const fake = new FakeGitHub()
    const { runner, calls } = fakeRunner()
    const gh = fake.client()
    // 1. 别的密钥签的
    await submit(gh, 'z'.repeat(43), ['xhs', 'item', 'search', '猫'])
    // 2. 本机策略不允许的平台
    await submit(gh, KEY, ['douyin', 'item', 'search', '猫'])
    // 3. 先正常执行一次，再把同一个签名的任务原样贴进新 issue（重放）
    const first = await submit(gh, KEY, ['xhs', 'item', 'search', '狗'])
    const policy = parsePolicy(JSON.stringify({ allow: ['xhs'] }))
    expect(await worker(fake, { runner, policy }).poll()).toBe(3)
    await gh.createIssue('replay', block('catbus-task', first.task), [LABELS.submitted])
    expect(await worker(fake, { runner, policy }).poll()).toBe(1)

    expect(calls).toEqual([['xhs', 'item', 'search', '狗']])
    expect(fake.issues.map((i) => i.labels[0])).toEqual([LABELS.rejected, LABELS.rejected, LABELS.completed, LABELS.rejected])
    expect(fake.issues[0]!.comments[0]!.body).toMatch(/签名不对/)
    expect(fake.issues[1]!.comments[0]!.body).toMatch(/允许列表/)
    expect(fake.issues[3]!.comments[0]!.body).toMatch(/重放/)
  })

  it('伪造的结果评论被忽略', async () => {
    const fake = new FakeGitHub()
    const gh = fake.client()
    const sub = await submit(gh, KEY, ['xhs', 'item', 'search', '猫'])
    const forged = signResult('z'.repeat(43), { task_id: sub.task.id, state: 'completed', worker: 'evil', started_at: '', finished_at: '', exit_code: 0, message: null, artifacts: [] })
    await gh.comment(1, block('catbus-result', forged))
    expect(await findResult(gh, KEY, 1, sub.task.id)).toBeNull()
  })

  it('只处理交给自己的 target，以及没有 target 的任务', async () => {
    const fake = new FakeGitHub()
    const { runner, calls } = fakeRunner()
    const gh = fake.client()
    await submit(gh, KEY, ['xhs', 'item', 'search', 'a'], { target: 'win' })
    await submit(gh, KEY, ['xhs', 'item', 'search', 'b'], { target: 'mac' })
    await submit(gh, KEY, ['xhs', 'item', 'search', 'c'])
    expect(await worker(fake, { runner, target: 'mac' }).poll()).toBe(2)
    expect(calls.map((a) => a[3])).toEqual(['b', 'c'])
    expect(fake.issues[1]!.labels).toEqual([LABELS.completed, 'catbus:target:mac'])
  })

  it('结果太大时写进仓库文件，评论里只放指针，取回时校验 sha256', async () => {
    const fake = new FakeGitHub()
    const big = Array.from({ length: 2000 }, (_, i) => ({ id: String(i), text: 'x'.repeat(40) }))
    const { runner } = fakeRunner((a) => okEnvelope(a, big))
    const gh = fake.client()
    const sub = await submit(gh, KEY, ['xhs', 'item', 'search', '猫'])
    await worker(fake, { runner }).poll()
    expect(fake.issues[0]!.comments[0]!.body.length).toBeLessThan(INLINE_LIMIT)
    expect([...fake.files.keys()]).toEqual([`results/${sub.task.id}.json`])
    const result = (await findResult(gh, KEY, 1, sub.task.id))!
    expect((await resultEnvelope(gh, result, sub.task)).data).toEqual(big)
    fake.files.set(`results/${sub.task.id}.json`, JSON.stringify(okEnvelope(['xhs', 'item', 'search'])))
    await expect(resultEnvelope(gh, result, sub.task)).rejects.toThrow(/sha256/)
  })

  it('启动时把自己上次中断的任务标成失败', async () => {
    const fake = new FakeGitHub()
    const gh = fake.client()
    const sub = await submit(gh, KEY, ['xhs', 'item', 'search', '猫'], { target: 'mac' })
    await gh.updateIssue(1, { labels: [LABELS.working, 'catbus:target:mac'] })
    expect(await worker(fake, { target: 'mac' }).recover()).toBe(1)
    expect(fake.issues[0]!.labels[0]).toBe(LABELS.failed)
    expect((await findResult(gh, KEY, 1, sub.task.id))?.message).toMatch(/中断|退出/)
  })
})

describe('--remote', () => {
  it('splitRemoteFlags 只拿走 -- 之前的 --remote 选项', () => {
    expect(splitRemoteFlags(['xhs', 'item', 'search', '--remote', 'gh:a/b#mac', '--remote-timeout=60', '--', '--remote'])).toEqual({
      bus: 'gh:a/b#mac',
      timeoutMs: 60_000,
      async: false,
      argv: ['xhs', 'item', 'search', '--', '--remote'],
    })
    expect(splitRemoteFlags(['--remote', 'xhs', 'item', 'get', '1']).bus).toBeUndefined()
    expect(parseBus('gh:a/b#mac')).toEqual({ owner: 'a', repo: 'b', target: 'mac' })
    expect(() => parseBus('github.com/a/b')).toThrow(RemoteError)
  })

  it('等待 worker 交回结果，stdout 是原样的信封，退出码一致', async () => {
    const fake = new FakeGitHub()
    const out: string[] = []
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => (out.push(String(s)), true))
    const { runner } = fakeRunner((a) => ({ ...okEnvelope(a), ok: false, data: null, error: { code: 'RISK_CONTROL', message: '需要验证', hint: null, detail: { kind: 'captcha' } } }))
    const pending = runRemote(['xhs', 'item', 'search', '猫', '--remote', `gh:${OWNER}/bus`], { transport: fake.transport, log: () => {} })
    await vi.waitFor(() => expect(fake.issues.length).toBe(1))
    await worker(fake, { runner }).poll()
    expect(await pending).toBe(5)
    const env = JSON.parse(out.join(''))
    expect(env).toMatchObject({ ok: false, platform: 'xhs', error: { code: 'RISK_CONTROL' } })
  })

  it('白名单外的命令在提交前就报错，不开 issue', async () => {
    const fake = new FakeGitHub()
    const out: string[] = []
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => (out.push(String(s)), true))
    expect(await runRemote(['xhs', 'item', 'publish', '--title', 'x', '--remote', `gh:${OWNER}/bus`], { transport: fake.transport })).toBe(2)
    expect(fake.issues).toEqual([])
    expect(JSON.parse(out.join('')).error.code).toBe('UNSUPPORTED')
  })

  it('--remote-async 立即返回任务；remote get 取结果', async () => {
    const fake = new FakeGitHub()
    const out: string[] = []
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => (out.push(String(s)), true))
    expect(await runRemote(['xhs', 'item', 'search', '猫', '--remote', `gh:${OWNER}/bus`, '--remote-async'], { transport: fake.transport })).toBe(0)
    expect(JSON.parse(out.pop()!).data).toMatchObject({ task: `gh:${OWNER}/bus#1`, state: 'submitted' })
    expect(await getRemote(`gh:${OWNER}/bus#1`, undefined, { transport: fake.transport })).toBe(0)
    expect(JSON.parse(out.pop()!).data.state).toBe('submitted')
    await worker(fake).poll()
    expect(await getRemote('#1', `gh:${OWNER}/bus`, { transport: fake.transport })).toBe(0)
    expect(JSON.parse(out.pop()!)).toMatchObject({ ok: true, platform: 'xhs', data: [{ id: '1' }] })
  })

  it('没有密钥或 token 时说明要设置什么', async () => {
    const out: string[] = []
    vi.spyOn(process.stdout, 'write').mockImplementation((s) => (out.push(String(s)), true))
    delete process.env.CATBUS_REMOTE_KEY
    expect(await runRemote(['xhs', 'item', 'search', '猫', '--remote', 'gh:a/b'])).toBe(2)
    expect(JSON.parse(out.pop()!).error.message).toMatch(/CATBUS_REMOTE_KEY/)
  })
})
