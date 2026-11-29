import { describe, expect, it } from 'vitest'
import * as proxy from '../../src/agent/proxy.js'
import { CatbusError } from '../../src/core/errors.js'
import { useTempHome } from '../helpers.js'

// fork（anything-cli）：按账号的代理（src/agent/proxy.ts）。

describe('account proxy', () => {
  useTempHome()

  it('--proxy > 账号代理 > 平台 / 全局代理；direct 表示不走代理', async () => {
    await proxy.set('xhs', 'work', 'socks5://127.0.0.1:1080')
    await proxy.set('xhs', 'home', 'direct')
    const net = () => ({ proxy: 'http://global:1', timeout: 30 })
    expect((await proxy.applyAccountProxy(net(), 'xhs', 'work', undefined)).proxy).toBe('socks5://127.0.0.1:1080')
    expect((await proxy.applyAccountProxy(net(), 'xhs', 'home', undefined)).proxy).toBeNull()
    expect((await proxy.applyAccountProxy(net(), 'xhs', 'other', undefined)).proxy).toBe('http://global:1')
    expect((await proxy.applyAccountProxy(net(), 'xhs', null, undefined)).proxy).toBe('http://global:1')
    expect((await proxy.applyAccountProxy(net(), 'douyin', 'work', undefined)).proxy).toBe('http://global:1')
    // 命令行的 --proxy 已经由 resolveNetwork 放进 network，账号代理不覆盖它
    expect((await proxy.applyAccountProxy({ proxy: 'http://cli:1', timeout: 30 }, 'xhs', 'work', 'http://cli:1')).proxy).toBe('http://cli:1')
  })

  it('校验地址，输出时密码打码，可以删除', async () => {
    await expect(proxy.set('xhs', 'work', 'ftp://x')).rejects.toBeInstanceOf(CatbusError)
    expect((await proxy.set('xhs', 'work', 'http://u:pw@1.2.3.4:8080')).proxy).toBe('http://u:***@1.2.3.4:8080')
    expect(await proxy.list()).toEqual([{ platform: 'xhs', account: 'work', proxy: 'http://u:***@1.2.3.4:8080' }])
    await proxy.unset('xhs', 'work')
    expect(await proxy.list()).toEqual([])
  })
})
