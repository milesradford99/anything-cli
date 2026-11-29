import { join } from 'node:path'
import { collectOptionKinds, parseArgv } from '../../cli/argv.js'
import { readTextIfExists } from '../../core/fsutil.js'
import { catbusHome } from '../../core/paths.js'
import { findPlatform, PLATFORMS } from '../../platforms/index.js'
import { buildCatalog, type CatalogEntry, findEntry } from '../catalog.js'

// fork（anything-cli）：远程任务能执行什么。中转（签名、总线、worker）在独立的 relay 项目里，这里只管 catbus 自己的规则。
//
// 两层：
//   1. 内置的硬规则（提交方和 worker 都检查，改不了）：
//      - 只有读取类命令（与 catbus-agent mcp --read-only 同一个判断，见 catalog.ts）。写操作、危险操作、
//        auth login / logout、下载、长连接一律不行；
//      - 不能带改变执行环境或输出的全局选项：--proxy、-y、-o、-v、--help、--version、--web；
//      - --raw 默认不行（原始对象里常有带签名的链接），本机策略打开 raw 才行；
//      - 不能 --all（翻页不封顶），--limit 不超过上限。
//   2. 本机策略文件 ~/.catbus/agent/remote.json（只在执行的一侧，提交方改不了）：
//      {
//        "allow": ["xhs", "douyin item search", "bilibili item *"],   // 不写时为全部读取类命令
//        "accounts": ["default"],                                    // -a 只能用这些；不写时不限
//        "raw": false,
//        "max_limit": 200
//      }

export interface RemotePolicy {
  allow: string[] | null
  accounts: string[] | null
  raw: boolean
  maxLimit: number
}

export const DEFAULT_MAX_LIMIT = 200

export const DEFAULT_POLICY: RemotePolicy = { allow: null, accounts: null, raw: false, maxLimit: DEFAULT_MAX_LIMIT }

/** 不能出现在远程任务里的全局选项。 */
const FORBIDDEN_GLOBALS = ['proxy', 'yes', 'output', 'verbose', 'help', 'version', 'web'] as const

export class RemoteError extends Error {
  code: string
  hint: string | null
  constructor(code: string, message: string, hint: string | null = null) {
    super(message)
    this.code = code
    this.hint = hint
  }
}

export function policyFile(): string {
  return join(catbusHome(), 'agent', 'remote.json')
}

const strList = (v: unknown, name: string): string[] | null => {
  if (v == null) return null
  if (!Array.isArray(v) || !v.every((s) => typeof s === 'string' && s.trim())) throw new RemoteError('USAGE', `${policyFile()}：${name} 应为字符串数组`)
  return v.map((s: string) => s.trim())
}

export function parsePolicy(text: string | null): RemotePolicy {
  if (text == null) return { ...DEFAULT_POLICY }
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(text)
  } catch (e) {
    throw new RemoteError('USAGE', `${policyFile()} 不是合法的 JSON：${(e as Error).message}`)
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new RemoteError('USAGE', `${policyFile()} 应为对象`)
  const unknown = Object.keys(raw).filter((k) => !['allow', 'accounts', 'raw', 'max_limit'].includes(k))
  if (unknown.length) throw new RemoteError('USAGE', `${policyFile()} 有不认识的键：${unknown.join(', ')}`)
  const maxLimit = raw.max_limit == null ? DEFAULT_MAX_LIMIT : Number(raw.max_limit)
  if (!Number.isInteger(maxLimit) || maxLimit < 1) throw new RemoteError('USAGE', `${policyFile()}：max_limit 应为正整数`)
  if (raw.raw != null && typeof raw.raw !== 'boolean') throw new RemoteError('USAGE', `${policyFile()}：raw 应为 true / false`)
  return { allow: strList(raw.allow, 'allow'), accounts: strList(raw.accounts, 'accounts'), raw: raw.raw === true, maxLimit }
}

export async function loadPolicy(): Promise<RemotePolicy> {
  return parsePolicy(await readTextIfExists(policyFile()))
}

let catalog: CatalogEntry[] | null = null
let kinds: ReturnType<typeof collectOptionKinds> | null = null

/** `xhs`、`xhs item`、`xhs item search`、`xhs item *`、`*`。平台可以写别名。 */
export function matchAllow(pattern: string, platform: string, resource: string, action: string): boolean {
  const [p, r, a, ...extra] = pattern.trim().split(/\s+/)
  if (extra.length) return false
  if (p !== '*' && (findPlatform(p!)?.id ?? p) !== platform) return false
  if (r != null && r !== '*' && r !== resource) return false
  if (a != null && a !== '*' && a !== action) return false
  return true
}

export interface CheckedTask {
  platform: string
  command: string
  entry: CatalogEntry
}

const deny = (message: string, hint: string | null = null) => new RemoteError('UNSUPPORTED', message, hint)

/**
 * 检查一条 argv 能不能远程执行。提交方用 DEFAULT_POLICY（只有硬规则），worker 用本机策略。
 * 选项的解析用 catbus 自己的 argv 解析器，与真正执行时一致。
 */
export function checkArgv(argv: string[], policy: RemotePolicy = DEFAULT_POLICY): CheckedTask {
  catalog ??= buildCatalog({ readOnly: true })
  kinds ??= collectOptionKinds(PLATFORMS)
  let parsed
  try {
    parsed = parseArgv(argv, kinds)
  } catch (e) {
    throw deny(`参数无法解析：${(e as Error).message}`)
  }
  if (argv.includes('--remote') || argv.some((a) => a.startsWith('--remote='))) throw deny('任务里不能再带 --remote')
  const [platformName, resource, action] = parsed.positionals
  if (!platformName || !resource || !action) throw deny('远程任务必须是平台命令：<platform> <resource> <action> ...')
  const platform = findPlatform(platformName)
  if (!platform) throw deny(`未知的平台：${platformName}`, 'catbus platforms')
  const entry = findEntry(catalog, platform.id, `${resource} ${action}`)
  if (!entry) throw deny(`${platform.id} ${resource} ${action} 不能远程执行：只开放已实现的读取类命令`, 'catbus-agent tools --read-only')
  if (entry.command.stream) throw deny('长连接命令不能远程执行')
  if (parsed.global.endpoint && parsed.global.endpoint !== entry.endpoint) throw deny('远程任务只能用平台的默认端')
  for (const g of FORBIDDEN_GLOBALS) if (parsed.global[g] != null) throw deny(`远程任务不能带 --${g}`)
  if (parsed.global.raw && !policy.raw) throw deny('远程任务默认不能带 --raw（原始对象里可能有带签名的链接）；需要时在本机的 remote.json 里打开 raw')
  if (parsed.options.all) throw deny('远程任务不能带 --all，用 --limit 限定条数')
  const limit = parsed.options.limit
  if (typeof limit === 'number' && limit > policy.maxLimit) throw deny(`--limit 不能超过 ${policy.maxLimit}`)
  const account = parsed.global.account
  if (account && policy.accounts && !policy.accounts.includes(account)) throw deny(`账号 ${account} 不在本机允许的账号里`)
  if (policy.allow && !policy.allow.some((p) => matchAllow(p, platform.id, entry.command.resource, entry.command.action))) {
    throw deny(`${platform.id} ${entry.command.key} 不在本机的允许列表里（${policyFile()}）`)
  }
  return { platform: platform.id, command: entry.command.key, entry }
}
