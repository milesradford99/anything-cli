// fork（anything-cli）：按账号的代理。
//
// catbus 自己的优先级是 --proxy > <platform>.proxy > proxy（config.toml，AGENTS 5.5）。这里在 --proxy 之后、
// 平台代理之前加一层账号代理：同一个平台的不同账号可以走不同的出口，避免多个账号共用一个 IP。
//   --proxy > 账号代理（agent/proxy.json）> <platform>.proxy > proxy
// 账号代理取 "direct" 时这个账号不走代理，即使配置了平台代理或全局代理。
// 文件在 CATBUS_HOME/agent/proxy.json，随登录态保险库同步（见 vault.ts）。

import { join } from 'node:path'
import { checkProxy } from '../core/config.js'
import { CatbusError } from '../core/errors.js'
import { readTextIfExists, writeFileAtomic } from '../core/fsutil.js'
import { catbusHome } from '../core/paths.js'

export const DIRECT = 'direct'

interface ProxyFile {
  schema: 1
  /** 键为 `<platform>/<account>`，值为代理地址或 "direct"。 */
  accounts: Record<string, string>
}

export function proxyFile(): string {
  return join(catbusHome(), 'agent', 'proxy.json')
}

async function load(): Promise<ProxyFile> {
  const text = await readTextIfExists(proxyFile())
  if (text == null) return { schema: 1, accounts: {} }
  try {
    const f = JSON.parse(text) as ProxyFile
    if (f?.schema === 1 && f.accounts && typeof f.accounts === 'object') return f
  } catch {}
  throw new CatbusError('ERROR', `代理配置文件损坏：${proxyFile()}`, { hint: '修好或删掉这个文件' })
}

const keyOf = (platform: string, account: string) => `${platform}/${account}`

export function checkValue(value: string): string {
  return value === DIRECT ? DIRECT : checkProxy(value)
}

/** 这个账号的代理：未设置时 undefined，"direct" 时 null。 */
export async function accountProxy(platform: string, account: string | null): Promise<string | null | undefined> {
  if (account == null) return undefined
  const v = (await load()).accounts[keyOf(platform, account)]
  if (v == null) return undefined
  return v === DIRECT ? null : checkProxy(v)
}

/**
 * dispatch 的钩子：catbus 已经按 --proxy / 平台 / 全局算好了 network.proxy，没有 --proxy 时用账号代理覆盖。
 * 原地改 network，返回它。
 */
export async function applyAccountProxy<T extends { proxy: string | null }>(network: T, platform: string, account: string | null, cliProxy: string | undefined): Promise<T> {
  if (cliProxy != null) return network
  const v = await accountProxy(platform, account)
  if (v !== undefined) network.proxy = v
  return network
}

export async function list(): Promise<{ platform: string; account: string; proxy: string }[]> {
  return Object.entries((await load()).accounts)
    .map(([k, proxy]) => {
      const [platform, account] = k.split('/') as [string, string]
      return { platform, account, proxy: redact(proxy) }
    })
    .sort((a, b) => `${a.platform}/${a.account}`.localeCompare(`${b.platform}/${b.account}`))
}

export async function set(platform: string, account: string, value: string): Promise<{ platform: string; account: string; proxy: string }> {
  const f = await load()
  f.accounts[keyOf(platform, account)] = checkValue(value)
  await writeFileAtomic(proxyFile(), JSON.stringify(f, null, 2) + '\n')
  return { platform, account, proxy: redact(value) }
}

export async function unset(platform: string, account: string): Promise<{ platform: string; account: string; proxy: null }> {
  const f = await load()
  delete f.accounts[keyOf(platform, account)]
  await writeFileAtomic(proxyFile(), JSON.stringify(f, null, 2) + '\n')
  return { platform, account, proxy: null }
}

/** 输出时把代理地址里的密码打码。 */
export function redact(value: string | null): string {
  if (value == null || value === DIRECT) return value ?? DIRECT
  try {
    const u = new URL(value)
    if (u.password) u.password = '***'
    return u.toString().replace(/\/$/, '')
  } catch {
    return value
  }
}
