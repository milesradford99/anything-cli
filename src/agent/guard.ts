import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { CatbusError } from '../core/errors.js'
import { readTextIfExists, writeFileAtomic } from '../core/fsutil.js'
import type { Logger } from '../core/log.js'
import { catbusHome } from '../core/paths.js'

// fork（anything-cli）：风控冷却与调用限速。
//
// 给 Agent 用的 CLI 最怕的是“遇到风控还在一直打”：账号被打上标记，验证码越来越难，甚至封号。这里做两件事：
//   1. 冷却：某个平台的命令返回 RISK_CONTROL 后，这个平台进入冷却期。冷却期内的命令不发请求，直接报 RISK_CONTROL，
//      detail.cooldown 为 true。冷却时长按风控种类给基数，24 小时内反复触发时翻倍，最长 12 小时。
//      catbus 自己不会因为风控自动重试，这里也不重试：冷却期结束前，要么等，要么由人完成验证后手动解除。
//   2. 限速：同一平台相邻两次调用至少间隔一段时间（跨进程生效，状态记在文件里），Agent 连续调用时自动放慢。
//
// 只在 dispatch.ts 的 runPlatform 里挂了两个钩子（before / after），auth 命令和 --dry-run 不受影响。
// 状态文件在 ~/.catbus/cache/agent/guard.json，属于 cache，删掉等于全部解除。
//
// 环境变量：
//   CATBUS_GUARD=off                  关掉冷却和限速
//   CATBUS_GUARD_INTERVAL=<毫秒>       所有平台的最小间隔
//   CATBUS_GUARD_INTERVAL_<平台>=<毫秒> 单个平台的最小间隔，例如 CATBUS_GUARD_INTERVAL_XHS=5000
//   CATBUS_GUARD_COOLDOWN=<分钟>       冷却基数，覆盖按种类给的默认值

/** 相邻两次调用的最小间隔（毫秒）。没有列出的平台用 DEFAULT_INTERVAL。 */
export const INTERVALS: Record<string, number> = {
  xhs: 3000,
  douyin: 2000,
  tiktok: 2000,
  kuaishou: 2000,
  xianyu: 2000,
  taobao: 2000,
  jd: 2000,
  weibo: 1500,
  x: 1500,
  bilibili: 1000,
  12306: 500,
}
export const DEFAULT_INTERVAL = 1000

/** 冷却基数（分钟），按 RISK_CONTROL 的 detail.kind。 */
export const COOLDOWN_MINUTES: Record<string, number> = { captcha: 30, rate_limit: 15, blocked: 120 }
const DEFAULT_COOLDOWN_MINUTES = 30
const MAX_COOLDOWN_MS = 12 * 3600_000
const STRIKE_WINDOW_MS = 24 * 3600_000

export interface PlatformState {
  /** 上一次调用开始的时间（毫秒时间戳）。 */
  last_call: number | null
  /** 冷却到什么时候（毫秒时间戳），null 表示没有冷却。 */
  cooldown_until: number | null
  /** 24 小时内触发风控的次数。 */
  strikes: number
  last_strike: number | null
  /** 最近一次风控的情况。 */
  reason: { command: string; message: string; kind: string | null; verify_url: string | null } | null
}

export interface GuardState {
  schema: 1
  platforms: Record<string, PlatformState>
}

interface CommandLike {
  key: string
  resource: string
}

export function guardFile(): string {
  return join(catbusHome(), 'cache', 'agent', 'guard.json')
}

export function enabled(): boolean {
  const v = (process.env.CATBUS_GUARD ?? '').toLowerCase()
  // 上游的离线测试在同一进程里连续跑大量命令：不显式打开时不限速，免得改动上游的测试配置
  if (v === '' && process.env.VITEST) return false
  return !['off', '0', 'false', 'no'].includes(v)
}

export function intervalFor(platform: string): number {
  const own = process.env[`CATBUS_GUARD_INTERVAL_${platform.toUpperCase()}`]
  const all = process.env.CATBUS_GUARD_INTERVAL
  for (const v of [own, all]) {
    if (v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0) return Number(v)
  }
  return INTERVALS[platform] ?? DEFAULT_INTERVAL
}

export function cooldownMs(kind: string | null, strikes: number): number {
  const env = process.env.CATBUS_GUARD_COOLDOWN
  const base = env != null && env !== '' && Number(env) >= 0 ? Number(env) : (COOLDOWN_MINUTES[kind ?? ''] ?? DEFAULT_COOLDOWN_MINUTES)
  return Math.min(base * 60_000 * 2 ** Math.max(0, strikes - 1), MAX_COOLDOWN_MS)
}

function blank(): PlatformState {
  return { last_call: null, cooldown_until: null, strikes: 0, last_strike: null, reason: null }
}

export async function readState(): Promise<GuardState> {
  const text = await readTextIfExists(guardFile()).catch(() => null)
  if (text) {
    try {
      const parsed = JSON.parse(text) as GuardState
      if (parsed?.schema === 1 && parsed.platforms && typeof parsed.platforms === 'object') return parsed
    } catch {}
  }
  return { schema: 1, platforms: {} }
}

async function update(platform: string, fn: (s: PlatformState) => void): Promise<PlatformState> {
  const state = await readState()
  const s = { ...blank(), ...state.platforms[platform] }
  fn(s)
  state.platforms[platform] = s
  await writeFileAtomic(guardFile(), JSON.stringify(state, null, 2) + '\n')
  return s
}

/** auth 命令（登录态查询、切换账号）不受冷却和限速限制：完成验证后要能查登录态。 */
export const exempt = (command: CommandLike) => command.resource === 'auth'

function minutes(ms: number): string {
  const m = Math.ceil(ms / 60_000)
  return m >= 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分钟` : `${m} 分钟`
}

/** 冷却中的错误。detail.cooldown 为 true，after() 据此不再累加次数。 */
export function cooldownError(platform: string, s: PlatformState, now = Date.now()): CatbusError {
  const until = s.cooldown_until!
  const last = s.reason
  return new CatbusError(
    'RISK_CONTROL',
    `${platform} 正处于风控冷却期，还剩 ${minutes(until - now)}，本次没有发出请求${last ? `（上次：${last.command}：${last.message}）` : ''}`,
    {
      hint: `不要重试。${last?.verify_url ? `先在浏览器里打开 ${last.verify_url} 完成验证，再` : '等冷却结束，或由人确认风控已解除后'}运行 catbus-agent guard clear ${platform}`,
      detail: {
        kind: last?.kind ?? 'blocked',
        cooldown: true,
        until: new Date(until).toISOString(),
        strikes: s.strikes,
        verify_url: last?.verify_url ?? null,
      },
    },
  )
}

/** 命令调用 handler 之前：冷却中直接报错；否则按最小间隔等待，并记下这次调用的时间。 */
export async function before(platform: string, command: CommandLike, log?: Pick<Logger, 'debug' | 'info'>): Promise<void> {
  if (!enabled() || exempt(command)) return
  const state = await readState()
  const s = state.platforms[platform]
  const now = Date.now()
  if (s?.cooldown_until != null && s.cooldown_until > now) throw cooldownError(platform, s, now)
  const interval = intervalFor(platform)
  const wait = s?.last_call != null ? s.last_call + interval - now : 0
  if (wait > 0) {
    log?.debug(`限速：${platform} 距上次调用不足 ${interval}ms，等待 ${wait}ms`)
    await sleep(wait)
  }
  await update(platform, (p) => {
    p.last_call = Date.now()
    if (p.cooldown_until != null && p.cooldown_until <= p.last_call) p.cooldown_until = null
  }).catch(() => {})
}

/** 命令失败之后：RISK_CONTROL（且不是冷却本身）时让这个平台进入冷却。 */
export async function after(platform: string, command: CommandLike, err: unknown): Promise<void> {
  if (!enabled() || exempt(command)) return
  if (!(err instanceof CatbusError) || err.code !== 'RISK_CONTROL') return
  const detail = (err.detail ?? {}) as Record<string, unknown>
  if (detail.cooldown === true) return
  const kind = typeof detail.kind === 'string' ? detail.kind : null
  const verify = typeof detail.verify_url === 'string' ? detail.verify_url : null
  await update(platform, (p) => {
    const now = Date.now()
    p.strikes = p.last_strike != null && now - p.last_strike < STRIKE_WINDOW_MS ? p.strikes + 1 : 1
    p.last_strike = now
    p.cooldown_until = now + cooldownMs(kind, p.strikes)
    p.reason = { command: command.key, message: err.message, kind, verify_url: verify }
  }).catch(() => {})
}

/** 解除冷却（不清零次数：24 小时内再触发仍会翻倍）。不给平台时解除全部。返回被解除的平台。 */
export async function clear(platform?: string): Promise<string[]> {
  const state = await readState()
  const cleared: string[] = []
  for (const [id, s] of Object.entries(state.platforms)) {
    if (platform != null && id !== platform) continue
    if (s.cooldown_until != null) cleared.push(id)
    s.cooldown_until = null
  }
  await writeFileAtomic(guardFile(), JSON.stringify(state, null, 2) + '\n')
  return cleared
}

export interface GuardStatus {
  platform: string
  cooling: boolean
  until: string | null
  remaining_seconds: number
  strikes: number
  interval_ms: number
  reason: PlatformState['reason']
}

export async function status(now = Date.now()): Promise<GuardStatus[]> {
  const state = await readState()
  return Object.entries(state.platforms).map(([platform, s]) => {
    const cooling = s.cooldown_until != null && s.cooldown_until > now
    return {
      platform,
      cooling,
      until: cooling ? new Date(s.cooldown_until!).toISOString() : null,
      remaining_seconds: cooling ? Math.ceil((s.cooldown_until! - now) / 1000) : 0,
      strikes: s.last_strike != null && now - s.last_strike < STRIKE_WINDOW_MS ? s.strikes : 0,
      interval_ms: intervalFor(platform),
      reason: s.reason,
    }
  })
}
