import { z } from 'zod'
import { describeOption, flagName, PAGING } from '../core/options.js'
import { type AvailableEndpoint, type Command, type Endpoint, type Platform, sortCommands } from '../core/registry.js'
import { findPlatform, PLATFORMS } from '../platforms/index.js'
import { READ_ACTIONS } from '../tui/model.js'

// fork（anything-cli）：从 catbus 的注册表算出给 Agent 用的命令目录（MCP 工具、Skills、catbus-agent tools 共用）。
// 只读注册表，不改它；上游新增平台或命令时，这里自动跟上。

/** 不暴露给 Agent 的命令：登录要人在终端里扫码、输验证码；登出会删掉本地凭证，也留给人来做。 */
export const AGENT_EXCLUDED = new Set(['auth login', 'auth logout'])

/** 长连接命令在 MCP 里必须有时长：默认 30 秒，最长 5 分钟。 */
export const STREAM_DEFAULT = '30s'
export const STREAM_MAX_MS = 5 * 60_000

export interface JsonSchema {
  type?: string | string[]
  properties?: Record<string, JsonSchema>
  required?: string[]
  [k: string]: unknown
}

export interface CatalogEntry {
  /** MCP 工具名：`<platform>_<resource>_<action>`（AGENTS 7.6）。 */
  name: string
  platform: Platform
  endpoint: Endpoint
  command: Command
  /** 不改平台上的数据（读取类动作、长连接监听）。 */
  readOnly: boolean
  /** 需要危险操作确认（AGENTS 4.11）。 */
  destructive: boolean
  /** 与位置参数同名、在工具参数里改名为 `opt_<名字>` 的选项。 */
  renamed: Record<string, string>
}

export function toolName(platform: Platform, command: Command): string {
  return `${platform.id}_${command.resource}_${command.action}`
}

export function isReadOnly(command: Command): boolean {
  if (command.stream) return command.action === 'listen'
  return READ_ACTIONS.has(command.action) && !command.confirm
}

export function isDestructive(command: Command): boolean {
  return command.confirm != null && command.confirm !== false
}

export interface CatalogFilter {
  /** 只要这些平台（规范 id 或别名）。 */
  platforms?: string[]
  readOnly?: boolean
}

/** 每个平台默认端上已实现、可以交给 Agent 的命令，按平台、词表顺序。 */
export function buildCatalog(filter: CatalogFilter = {}): CatalogEntry[] {
  const wanted = filter.platforms?.length ? new Set(filter.platforms.map((n) => findPlatform(n)?.id ?? n)) : null
  const out: CatalogEntry[] = []
  for (const platform of PLATFORMS) {
    if (wanted && !wanted.has(platform.id)) continue
    const endpoint = platform.defaultEndpoint
    const ep = platform.endpoints[endpoint] as AvailableEndpoint
    for (const command of sortCommands(ep.commands.values())) {
      if (command.status !== 'implemented' || AGENT_EXCLUDED.has(command.key)) continue
      const readOnly = isReadOnly(command)
      if (filter.readOnly && !readOnly) continue
      const argNames = new Set(command.args.map((a) => a.name))
      const renamed: Record<string, string> = {}
      for (const k of Object.keys(command.options)) if (argNames.has(k) || GLOBAL_INPUTS.has(k)) renamed[k] = `opt_${k}`
      out.push({ name: toolName(platform, command), platform, endpoint, command, readOnly, destructive: isDestructive(command), renamed })
    }
  }
  return out
}

export function findEntry(catalog: CatalogEntry[], platform: string, key: string): CatalogEntry | undefined {
  const id = findPlatform(platform)?.id ?? platform
  const k = key.trim().replace(/[\s_]+/g, ' ')
  return catalog.find((e) => e.platform.id === id && e.command.key === k)
}

/** 每个工具都有的公共参数（对应 catbus 的全局选项）。 */
const GLOBAL_INPUTS = new Set(['account', 'fields', 'raw', 'yes', 'dry_run'])

function optionsSchema(command: Command): JsonSchema {
  const schema = z.toJSONSchema(z.object(command.options), { unrepresentable: 'any', io: 'input' }) as JsonSchema
  delete schema.$schema
  return schema
}

/** 一个命令的工具参数：位置参数、命令选项（同名的改成 opt_<名字>）、公共参数，全部摊平在一层。 */
export function inputSchema(entry: CatalogEntry): JsonSchema {
  const { command } = entry
  const properties: Record<string, JsonSchema> = {}
  const required: string[] = []
  for (const a of command.args) {
    properties[a.name] = { type: 'string', description: a.summary + (a.default ? `，默认 ${a.default}` : '') }
    if (!a.optional) required.push(a.name)
  }
  const opts = optionsSchema(command)
  for (const [k, s] of Object.entries(opts.properties ?? {})) {
    const name = entry.renamed[k] ?? k
    const info = describeOption(command.options[k]!)
    properties[name] = { ...s, description: `--${flagName(k)}${s.description ? `：${s.description}` : info.description ? `：${info.description}` : ''}` }
    if (k === 'duration' && command.stream) properties[name]!.description += `（MCP 里默认 ${STREAM_DEFAULT}，最长 5 分钟）`
  }
  for (const k of opts.required ?? []) {
    // zod 把带默认值的选项也列进 required（io: input 时不会，这里再保险一次）
    if (describeOption(command.options[k]!).required) required.push(entry.renamed[k] ?? k)
  }
  properties.account = { type: 'string', description: '-a：使用哪个账号，默认当前账号（catbus auth list 查看）' }
  properties.fields = { type: 'string', description: '--fields：只返回这些字段，逗号分隔，点号进入嵌套，例如 id,url,title,author.name。结果很大时务必使用' }
  properties.raw = { type: 'boolean', description: '--raw：返回平台原始对象' }
  properties.dry_run = { type: 'boolean', description: '--dry-run：只校验参数，不发请求' }
  if (entry.destructive) properties.yes = { type: 'boolean', description: '-y：确认执行这个危险操作（删除、撤回、投币等）。只有用户明确同意后才设为 true' }
  return { type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false }
}

export function describe(entry: CatalogEntry): string {
  const c = entry.command
  const parts = [`${entry.platform.name}（${entry.platform.id}）：${c.summary}。`, `输出 ${c.output}${c.paged ? '，分页（limit / cursor / all）' : ''}${c.stream ? '，长连接：收集 duration 内的事件后返回' : ''}。`]
  if (c.auth === 'required') parts.push('需要登录。')
  if (entry.destructive) parts.push('危险操作：需要 yes=true，先征得用户同意。')
  else if (!entry.readOnly) parts.push('会修改平台或本地数据。')
  if (c.note) parts.push(c.note)
  return parts.join('')
}

/** catbus 的 argv（不含程序名），位置参数一律放在 `--` 之后。 */
export function toArgv(entry: CatalogEntry, input: Record<string, unknown>): string[] {
  const { platform, command } = entry
  const argv: string[] = [platform.id, command.resource, command.action, '-o', 'json']
  if (entry.endpoint !== platform.defaultEndpoint) argv.push('-e', entry.endpoint)
  if (typeof input.account === 'string' && input.account) argv.push('-a', input.account)
  if (typeof input.fields === 'string' && input.fields) argv.push('--fields', input.fields)
  if (input.raw === true) argv.push('--raw')
  if (input.dry_run === true) argv.push('--dry-run')
  if (input.yes === true && entry.destructive) argv.push('-y')

  const back = new Map(Object.entries(entry.renamed).map(([k, v]) => [v, k]))
  const known = new Set([...command.args.map((a) => a.name), ...GLOBAL_INPUTS])
  const options: Record<string, unknown> = {}
  for (const [name, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue
    const key = back.get(name) ?? name
    if (back.has(name) || (!known.has(name) && key in command.options)) options[key] = value
    else if (!known.has(name)) throw new InputError(`${entry.name} 没有参数 ${name}`)
  }
  if (command.stream) {
    const d = (options.duration as string | undefined) ?? STREAM_DEFAULT
    options.duration = d
  }
  for (const [key, value] of Object.entries(options)) {
    const flag = `--${flagName(key)}`
    if (Array.isArray(value)) for (const v of value) argv.push(`${flag}=${String(v)}`)
    else if (value === true) argv.push(flag)
    else if (value === false) continue
    else argv.push(`${flag}=${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
  }

  const positionals: string[] = []
  for (const a of command.args) {
    const v = input[a.name]
    if (v == null || v === '') break
    positionals.push(String(v))
  }
  const after = command.args.slice(positionals.length).find((a) => input[a.name] != null && input[a.name] !== '')
  if (after) throw new InputError(`给了 ${after.name}，但前面的参数 ${command.args[positionals.length]!.name} 没有给`)
  if (positionals.length) argv.push('--', ...positionals)
  return argv
}

export class InputError extends Error {}

/** 分页选项的名字（Skills 里单独说明，不在每个命令下重复）。 */
export const PAGING_KEYS = new Set(Object.keys(PAGING))
