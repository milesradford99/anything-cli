import { describeOption, flagName, parseDuration } from '../core/options.js'
import { findPlatform, PLATFORMS } from '../platforms/index.js'
import { AGENT_EXCLUDED, buildCatalog, type CatalogEntry, describe, findEntry, InputError, inputSchema, type JsonSchema, STREAM_MAX_MS, toArgv } from './catalog.js'
import * as guard from './guard.js'
import { type Envelope, type Runner, spawnRunner } from './runner.js'

// fork（anything-cli）：MCP 工具的实现，和传输层（stdio）分开，方便测试。
//
// 两种工具集：
//   compact（默认）：5 个通用工具，按需查目录、再用 catbus_run 运行。catbus 有四百多条命令，
//                    全部列成工具会占满 Agent 的上下文，所以默认不展开。
//   full：每条命令一个工具（<platform>_<resource>_<action>），配合 --platforms 只展开要用的平台。

export type ToolMode = 'compact' | 'full' | 'both'

export interface ToolOptions {
  mode?: ToolMode
  platforms?: string[]
  readOnly?: boolean
  /** 单次调用的超时（毫秒），默认 180 秒。 */
  timeout?: number
  /** 返回给 Agent 的 JSON 文本上限（字节），超过时截掉列表的尾部，默认 400 KB。 */
  maxOutput?: number
  runner?: Runner
}

export interface ToolAnnotations {
  title?: string
  readOnlyHint?: boolean
  destructiveHint?: boolean
  idempotentHint?: boolean
  openWorldHint?: boolean
}

export interface ToolResult {
  content: { type: 'text'; text: string }[]
  structuredContent?: Record<string, unknown>
  isError?: boolean
}

export interface AgentTool {
  name: string
  title: string
  description: string
  inputSchema: JsonSchema
  annotations: ToolAnnotations
  call(input: Record<string, unknown>, signal?: AbortSignal): Promise<ToolResult>
}

const textResult = (value: unknown, isError = false): ToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(value) }],
  ...(value && typeof value === 'object' && !Array.isArray(value) ? { structuredContent: value as Record<string, unknown> } : {}),
  ...(isError ? { isError: true } : {}),
})

function usageEnvelope(entry: Pick<CatalogEntry, 'platform' | 'command'> | null, message: string, hint: string | null = null): Envelope {
  return {
    ok: false,
    platform: entry?.platform.id ?? null,
    endpoint: entry?.platform.defaultEndpoint ?? null,
    resource: entry?.command.resource ?? null,
    action: entry?.command.action ?? null,
    account: null,
    data: null,
    page: null,
    error: { code: 'USAGE', message, hint, detail: null },
  }
}

/** 列表太大时截掉尾部，免得一次塞满 Agent 的上下文。 */
export function fit(envelope: Envelope, max: number): Envelope & { truncated?: { total: number; returned: number } } {
  const text = JSON.stringify(envelope)
  if (text.length <= max || !Array.isArray(envelope.data)) return envelope
  const items = envelope.data
  let lo = 0
  let hi = items.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (JSON.stringify({ ...envelope, data: items.slice(0, mid) }).length <= max) lo = mid
    else hi = mid - 1
  }
  return { ...envelope, data: items.slice(0, lo), truncated: { total: items.length, returned: lo } }
}

export function createTools(options: ToolOptions = {}): AgentTool[] {
  const mode = options.mode ?? 'compact'
  const runner = options.runner ?? spawnRunner
  const timeout = options.timeout ?? 180_000
  const maxOutput = options.maxOutput ?? 400_000
  const catalog = buildCatalog({ platforms: options.platforms, readOnly: options.readOnly })
  const platformIds = new Set(catalog.map((e) => e.platform.id))

  // 同一平台的调用排队执行（跨进程的间隔由 guard 保证），不同平台可以并行
  const lanes = new Map<string, Promise<unknown>>()
  const serial = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
    const prev = lanes.get(key) ?? Promise.resolve()
    const next = prev.then(fn, fn)
    lanes.set(key, next.catch(() => {}))
    return next
  }

  async function execute(entry: CatalogEntry, input: Record<string, unknown>, signal?: AbortSignal): Promise<ToolResult> {
    let argv: string[]
    let streamMs = 0
    try {
      argv = toArgv(entry, input)
      if (entry.command.stream) {
        const raw = argv.find((a) => a.startsWith('--duration='))!.slice('--duration='.length)
        try {
          streamMs = parseDuration(raw)
        } catch {
          throw new InputError(`duration 的格式不对：${raw}`)
        }
        if (streamMs > STREAM_MAX_MS) throw new InputError(`duration 最长 5 分钟，收到 ${raw}`)
      }
    } catch (err) {
      if (err instanceof InputError) return textResult(usageEnvelope(entry, err.message, `catbus_describe 查看 ${entry.platform.id} ${entry.command.key} 的参数`), true)
      throw err
    }
    // 冷却中的平台不起子进程：直接报错（子进程里的 guard 也会拦，这里省一次启动）
    if (input.dry_run !== true && !guard.exempt(entry.command)) {
      const st = (await guard.readState()).platforms[entry.platform.id]
      if (guard.enabled() && st?.cooldown_until != null && st.cooldown_until > Date.now()) {
        const e = guard.cooldownError(entry.platform.id, st)
        return textResult({ ...usageEnvelope(entry, e.message), error: e.toJSON() }, true)
      }
    }
    const run = () => runner(argv, { timeout: timeout + streamMs, stream: entry.command.stream === true, signal, env: { CATBUS_AGENT: 'mcp' } })
    const { envelope } = await serial(entry.platform.id, run)
    const shaped = fit(envelope, maxOutput)
    return textResult(shaped, !envelope.ok)
  }

  const tools: AgentTool[] = []

  if (mode === 'compact' || mode === 'both') {
    tools.push(
      {
        name: 'catbus_platforms',
        title: '列出平台与命令',
        description:
          '列出 catbus 支持的平台（小红书 xhs、抖音 douyin、B 站 bilibili、微博 weibo、X、YouTube、12306 等）。给 platform 时列出这个平台能用的全部命令（命令名、说明、是否只读、是否要登录）。先用它找到命令，再用 catbus_describe 查参数、catbus_run 运行。',
        inputSchema: { type: 'object', properties: { platform: { type: 'string', description: '平台 id 或别名，例如 xhs、douyin、bili；不给时列出全部平台' } }, additionalProperties: false },
        annotations: { title: '列出平台与命令', readOnlyHint: true, openWorldHint: false },
        async call(input) {
          const name = typeof input.platform === 'string' ? input.platform : null
          if (name == null) {
            return textResult({
              ok: true,
              data: PLATFORMS.filter((p) => platformIds.has(p.id)).map((p) => ({
                id: p.id,
                name: p.name,
                aliases: p.aliases,
                item: p.item,
                commands: catalog.filter((e) => e.platform.id === p.id).length,
              })),
            })
          }
          const p = findPlatform(name)
          if (!p || !platformIds.has(p.id)) return textResult(usageEnvelope(null, `未知或未开放的平台：${name}`, 'catbus_platforms 不带参数列出全部平台'), true)
          return textResult({
            ok: true,
            data: {
              id: p.id,
              name: p.name,
              item: p.item,
              commands: catalog
                .filter((e) => e.platform.id === p.id)
                .map((e) => ({
                  command: e.command.key,
                  summary: e.command.summary,
                  args: e.command.args.map((a) => (a.optional ? `[${a.name}]` : `<${a.name}>`)).join(' '),
                  output: e.command.output,
                  read_only: e.readOnly,
                  ...(e.destructive ? { destructive: true } : {}),
                  auth: e.command.auth,
                })),
            },
          })
        },
      },
      {
        name: 'catbus_describe',
        title: '查看命令参数',
        description: '查看一条 catbus 命令的完整参数（JSON Schema）、输出类型和注意事项。catbus_run 的 args / options 照这里填。',
        inputSchema: {
          type: 'object',
          properties: {
            platform: { type: 'string', description: '平台 id 或别名' },
            command: { type: 'string', description: '命令，例如 "item search"、"comment list"' },
          },
          required: ['platform', 'command'],
          additionalProperties: false,
        },
        annotations: { title: '查看命令参数', readOnlyHint: true, openWorldHint: false },
        async call(input) {
          const entry = findEntry(catalog, String(input.platform), String(input.command))
          if (!entry) return textResult(usageEnvelope(null, `没有这条命令：${input.platform} ${input.command}`, `catbus_platforms {"platform":"${input.platform}"} 列出可用的命令`), true)
          const c = entry.command
          return textResult({
            ok: true,
            data: {
              platform: entry.platform.id,
              command: c.key,
              tool: entry.name,
              description: describe(entry),
              args: c.args.map((a) => ({ name: a.name, summary: a.summary, optional: a.optional === true, default: a.default ?? null })),
              options: Object.fromEntries(
                Object.entries(c.options).map(([k, s]) => {
                  const info = describeOption(s)
                  return [entry.renamed[k] ?? k, { flag: `--${flagName(k)}`, type: info.kind, required: info.required, default: info.default ?? null, values: info.values, description: info.description }]
                }),
              ),
              output: c.output,
              paged: c.paged === true,
              stream: c.stream === true,
              auth: c.auth,
              read_only: entry.readOnly,
              destructive: entry.destructive,
              input_schema: inputSchema(entry),
            },
          })
        },
      },
      {
        name: 'catbus_run',
        title: '运行 catbus 命令',
        description: [
          '运行一条 catbus 命令，返回统一的 JSON 信封 {ok, platform, resource, action, account, data, page, error}。',
          'args 是位置参数（按 catbus_describe 里的顺序，或按名字给对象），options 是命令选项（键用 catbus_describe 里的名字）。',
          '输出里的 id / url 可以直接作为下一条命令的参数（小红书优先用 url）。结果大时用 fields 只取需要的字段、用 limit 控制条数。',
          'error.code：AUTH_REQUIRED / AUTH_EXPIRED 请用户在终端运行 hint 里的登录命令；RISK_CONTROL 表示平台风控，不要重试，把 hint 告诉用户；',
          'USAGE / UNSUPPORTED 按 hint 改参数；NOT_IMPLEMENTED 表示这条命令还没实现。',
        ].join(''),
        inputSchema: {
          type: 'object',
          properties: {
            platform: { type: 'string', description: '平台 id 或别名' },
            command: { type: 'string', description: '命令，例如 "item search"' },
            args: {
              description: '位置参数：字符串数组（按顺序），或以参数名为键的对象',
              anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'object', additionalProperties: { type: 'string' } }],
            },
            options: { type: 'object', description: '命令选项，例如 {"limit": 20, "sort": "latest"}', additionalProperties: true },
            account: { type: 'string', description: '使用哪个账号，默认当前账号' },
            fields: { type: 'string', description: '只返回这些字段，例如 id,url,title,author.name' },
            raw: { type: 'boolean', description: '返回平台原始对象' },
            dry_run: { type: 'boolean', description: '只校验，不发请求' },
            yes: { type: 'boolean', description: '确认危险操作（删除、撤回、投币等）。只有用户明确同意后才设为 true' },
          },
          required: ['platform', 'command'],
          additionalProperties: false,
        },
        annotations: { title: '运行 catbus 命令', readOnlyHint: false, destructiveHint: true, openWorldHint: true },
        async call(input, signal) {
          const entry = findEntry(catalog, String(input.platform), String(input.command))
          if (!entry) {
            const p = findPlatform(String(input.platform))
            const hint = p ? `catbus_platforms {"platform":"${p.id}"} 列出可用的命令` : 'catbus_platforms 列出全部平台'
            const key = String(input.command).trim().split(/\s+/).join(' ')
            if (p && AGENT_EXCLUDED.has(key)) {
              // 登录 / 登出要人在终端里操作（扫码、短信、删除本地凭证），MCP 不代为执行
              return textResult(usageEnvelope(null, `${key} 不能通过 MCP 执行：需要用户在终端里操作`, `请用户在终端运行：catbus ${p.id} ${key}`), true)
            }
            const why = options.readOnly ? '（服务以只读模式启动，写操作不可用）' : ''
            return textResult(usageEnvelope(null, `没有这条命令：${input.platform} ${input.command}${why}`, hint), true)
          }
          const flat: Record<string, unknown> = {}
          const args = input.args
          if (Array.isArray(args)) {
            if (args.length > entry.command.args.length) return textResult(usageEnvelope(entry, `多余的位置参数：${args.slice(entry.command.args.length).join(' ')}`), true)
            args.forEach((v, i) => (flat[entry.command.args[i]!.name] = v))
          } else if (args && typeof args === 'object') Object.assign(flat, args)
          const opts = (input.options ?? {}) as Record<string, unknown>
          for (const [k, v] of Object.entries(opts)) {
            const key = k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
            flat[entry.renamed[key] ?? key] = v
          }
          for (const k of ['account', 'fields', 'raw', 'dry_run', 'yes']) if (input[k] !== undefined) flat[k] = input[k]
          return execute(entry, flat, signal)
        },
      },
      {
        name: 'catbus_accounts',
        title: '列出已登录账号',
        description: '列出所有平台上已登录的账号（catbus auth list）。没有账号的平台需要用户在终端运行 catbus <platform> auth login。',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        annotations: { title: '列出已登录账号', readOnlyHint: true, openWorldHint: false },
        async call(_input, signal) {
          const { envelope } = await runner(['auth', 'list', '-o', 'json'], { timeout, signal })
          return textResult(envelope, !envelope.ok)
        },
      },
      {
        name: 'catbus_guard',
        title: '查看风控冷却',
        description:
          '查看各平台的风控冷却和限速状态。某平台返回 RISK_CONTROL 后会冷却一段时间（期间的调用直接失败、不发请求），避免账号被进一步风控。冷却只能由用户在终端解除：catbus-agent guard clear <platform>。',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        annotations: { title: '查看风控冷却', readOnlyHint: true, openWorldHint: false },
        async call() {
          return textResult({ ok: true, data: { enabled: guard.enabled(), platforms: await guard.status() } })
        },
      },
    )
  }

  if (mode === 'full' || mode === 'both') {
    for (const entry of catalog) {
      tools.push({
        name: entry.name,
        title: `${entry.platform.name} ${entry.command.key}`,
        description: describe(entry),
        inputSchema: inputSchema(entry),
        annotations: {
          title: `${entry.platform.name}：${entry.command.summary}`,
          readOnlyHint: entry.readOnly,
          destructiveHint: entry.destructive,
          idempotentHint: entry.readOnly,
          openWorldHint: true,
        },
        call: (input, signal) => execute(entry, input, signal),
      })
    }
  }
  return tools
}

