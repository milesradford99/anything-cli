import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fakeResponse } from '../../src/core/http.js'
import { CatbusError } from '../../src/core/errors.js'
import * as guard from '../../src/agent/guard.js'
import { cli, mockTrain, useTempHome } from '../helpers.js'

// fork（anything-cli）：风控冷却与限速（src/agent/guard.ts）以及它在 dispatch.ts 里的两个钩子。

const ENV = ['CATBUS_GUARD', 'CATBUS_GUARD_INTERVAL', 'CATBUS_GUARD_INTERVAL_XHS', 'CATBUS_GUARD_COOLDOWN']
const cmd = { key: 'item search', resource: 'item' }

describe('guard', () => {
  useTempHome()
  const saved: Record<string, string | undefined> = {}
  beforeEach(() => {
    for (const k of ENV) saved[k] = process.env[k]
    process.env.CATBUS_GUARD = 'on'
    process.env.CATBUS_GUARD_INTERVAL = '0'
  })
  afterEach(() => {
    for (const k of ENV) if (saved[k] === undefined) delete process.env[k]
    else process.env[k] = saved[k]
  })

  it('测试进程里默认关闭，显式打开才生效', () => {
    delete process.env.CATBUS_GUARD
    expect(guard.enabled()).toBe(false)
    process.env.CATBUS_GUARD = 'on'
    expect(guard.enabled()).toBe(true)
    process.env.CATBUS_GUARD = 'off'
    expect(guard.enabled()).toBe(false)
  })

  it('间隔：平台默认值、全局覆盖、单平台覆盖', () => {
    delete process.env.CATBUS_GUARD_INTERVAL
    expect(guard.intervalFor('xhs')).toBe(3000)
    expect(guard.intervalFor('nope')).toBe(guard.DEFAULT_INTERVAL)
    process.env.CATBUS_GUARD_INTERVAL = '50'
    expect(guard.intervalFor('xhs')).toBe(50)
    process.env.CATBUS_GUARD_INTERVAL_XHS = '7'
    expect(guard.intervalFor('xhs')).toBe(7)
  })

  it('冷却时长按种类给基数，反复触发翻倍，最长 12 小时', () => {
    expect(guard.cooldownMs('captcha', 1)).toBe(30 * 60_000)
    expect(guard.cooldownMs('rate_limit', 1)).toBe(15 * 60_000)
    expect(guard.cooldownMs('rate_limit', 3)).toBe(60 * 60_000)
    expect(guard.cooldownMs('blocked', 10)).toBe(12 * 3600_000)
    expect(guard.cooldownMs(null, 1)).toBe(30 * 60_000)
  })

  it('RISK_CONTROL 之后进入冷却：before 直接报错，不再等待或发请求', async () => {
    await guard.before('xhs', cmd)
    const risk = new CatbusError('RISK_CONTROL', '需要验证', { detail: { kind: 'captcha', verify_url: 'https://example.com/verify' } })
    await guard.after('xhs', cmd, risk)
    const err = await guard.before('xhs', cmd).then(() => null, (e) => e)
    expect(err).toBeInstanceOf(CatbusError)
    expect(err.code).toBe('RISK_CONTROL')
    expect(err.detail).toMatchObject({ kind: 'captcha', cooldown: true, strikes: 1, verify_url: 'https://example.com/verify' })
    expect(err.hint).toContain('catbus-agent guard clear xhs')
    // 冷却本身的错误不再累加次数
    await guard.after('xhs', cmd, err)
    expect((await guard.readState()).platforms.xhs!.strikes).toBe(1)
    // 其他平台不受影响
    await expect(guard.before('bilibili', cmd)).resolves.toBeUndefined()
  })

  it('其他错误、auth 命令都不触发冷却', async () => {
    await guard.after('xhs', cmd, new CatbusError('UPSTREAM', 'x'))
    await guard.after('xhs', { key: 'auth status', resource: 'auth' }, new CatbusError('RISK_CONTROL', 'x'))
    await expect(guard.before('xhs', cmd)).resolves.toBeUndefined()
  })

  it('24 小时内再次触发：次数累加、时长翻倍；clear 解除冷却但保留次数', async () => {
    const risk = new CatbusError('RISK_CONTROL', 'x', { detail: { kind: 'rate_limit' } })
    await guard.after('douyin', cmd, risk)
    await guard.after('douyin', cmd, risk)
    const [s] = await guard.status()
    expect(s).toMatchObject({ platform: 'douyin', cooling: true, strikes: 2 })
    expect(s!.remaining_seconds).toBeGreaterThan(29 * 60)
    expect(await guard.clear('douyin')).toEqual(['douyin'])
    await expect(guard.before('douyin', cmd)).resolves.toBeUndefined()
    await guard.after('douyin', cmd, risk)
    expect((await guard.status())[0]!.strikes).toBe(3)
  })

  it('限速：距上次调用不足间隔时等待', async () => {
    process.env.CATBUS_GUARD_INTERVAL = '120'
    await guard.before('weibo', cmd)
    const t = Date.now()
    await guard.before('weibo', cmd)
    expect(Date.now() - t).toBeGreaterThanOrEqual(100)
  })

  it('经过 CLI：12306 返回 429 后进入冷却，之后的命令不联网直接报 RISK_CONTROL；--dry-run 不受影响', async () => {
    const { calls, restore } = mockTrain({ '/otn/resources/js/framework/station_name.js': () => fakeResponse('', { status: 429 }) })
    try {
      const first = await cli('12306', 'station', 'search', '北京')
      expect(first.env.error.code).toBe('RISK_CONTROL')
      const n = calls.length
      const second = await cli('12306', 'station', 'search', '上海')
      expect(second.code).toBe(5)
      expect(second.env.error.detail).toMatchObject({ cooldown: true, kind: 'rate_limit' })
      expect(calls.length).toBe(n)
      const dry = await cli('12306', 'station', 'search', '上海', '--dry-run')
      expect(dry.code).toBe(0)
    } finally {
      restore()
    }
  })
})
