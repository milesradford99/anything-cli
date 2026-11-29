import { mkdtempSync, rmSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as vault from '../../src/agent/vault.js'

// fork（anything-cli）：登录态保险库（src/agent/vault.ts）。两个「机器」各有自己的 CATBUS_HOME，共用一个保险库。

const ENV = ['CATBUS_HOME', 'CATBUS_VAULT', 'CATBUS_VAULT_KEY'] as const

describe('vault', () => {
  let root = ''
  let A = ''
  let B = ''
  let V = ''
  const saved: Record<string, string | undefined> = {}
  beforeEach(() => {
    for (const k of ENV) saved[k] = process.env[k]
    root = mkdtempSync(join(tmpdir(), 'catbus-vault-'))
    A = join(root, 'a')
    B = join(root, 'b')
    V = join(root, 'vault')
    process.env.CATBUS_VAULT = V
    delete process.env.CATBUS_VAULT_KEY
  })
  afterEach(() => {
    for (const k of ENV) if (saved[k] === undefined) delete process.env[k]
    else process.env[k] = saved[k]
    rmSync(root, { recursive: true, force: true })
  })

  const on = (home: string) => (process.env.CATBUS_HOME = home)
  const put = async (home: string, rel: string, text: string) => {
    await mkdir(dirname(join(home, rel)), { recursive: true })
    await writeFile(join(home, rel), text)
  }
  const get = (home: string, rel: string) => readFile(join(home, rel), 'utf8').catch(() => null)
  const cred = (account: string, updated: string, value: string) =>
    JSON.stringify({ schema: 1, platform: 'xhs', endpoint: 'web', account, updated_at: updated, scopes: { main: { cookies: [{ name: 'a1', value }] } } })
  const run = async (home: string, phase: vault.Phase) => (on(home), (await vault.sync(phase))!)

  it('没有设置时不启用；CATBUS_VAULT=off 关闭；保险库就是数据目录时不启用', () => {
    delete process.env.CATBUS_VAULT
    expect(vault.vaultDir()).toBeNull()
    process.env.CATBUS_VAULT = 'off'
    expect(vault.vaultDir()).toBeNull()
    process.env.CATBUS_VAULT = A
    on(A)
    expect(vault.vaultDir()).toBeNull()
  })

  it('一台机器登录，另一台机器拉下来；cache 不同步', async () => {
    await put(A, 'auth/xhs/web/default.json', cred('default', '2026-11-29T08:00:00+08:00', 'x'))
    await put(A, 'auth/xhs/web/_current', 'default\n')
    await put(A, 'config.toml', 'proxy = "http://127.0.0.1:7890"\n')
    await put(A, 'cache/xhs/qrcode.png', 'png')
    expect((await run(A, 'push')).pushed.sort()).toEqual(['auth/xhs/web/_current', 'auth/xhs/web/default.json', 'config.toml'])
    expect(await get(V, 'cache/xhs/qrcode.png')).toBeNull()
    expect((await run(B, 'pull')).pulled.length).toBe(3)
    expect(await get(B, 'auth/xhs/web/default.json')).toContain('"value":"x"')
  })

  it('只有一边改了就带到另一边；登出（删除）也会传过去', async () => {
    await put(A, 'auth/xhs/web/default.json', cred('default', '2026-11-29T08:00:00+08:00', 'x'))
    await run(A, 'push')
    await run(B, 'pull')
    // B 刷新了 cookie
    await put(B, 'auth/xhs/web/default.json', cred('default', '2026-11-29T09:00:00+08:00', 'y'))
    expect((await run(B, 'push')).pushed).toEqual(['auth/xhs/web/default.json'])
    expect((await run(A, 'pull')).pulled).toEqual(['auth/xhs/web/default.json'])
    expect(await get(A, 'auth/xhs/web/default.json')).toContain('"value":"y"')
    // A 登出
    await rm(join(A, 'auth/xhs/web/default.json'))
    expect((await run(A, 'push')).deleted).toEqual(['auth/xhs/web/default.json'])
    expect((await run(B, 'pull')).deleted).toEqual(['auth/xhs/web/default.json'])
    expect(await get(B, 'auth/xhs/web/default.json')).toBeNull()
  })

  it('两边都改了同一个凭证：取 updated_at 较新的，不管是 pull 还是 push', async () => {
    await put(A, 'auth/xhs/web/default.json', cred('default', '2026-11-29T08:00:00+08:00', 'x'))
    await run(A, 'push')
    await run(B, 'pull')
    await put(A, 'auth/xhs/web/default.json', cred('default', '2026-11-29T10:00:00+08:00', 'newer'))
    await put(B, 'auth/xhs/web/default.json', cred('default', '2026-11-29T09:00:00+08:00', 'older'))
    await run(A, 'push')
    const r = await run(B, 'push')
    expect(r.conflicts).toEqual(['auth/xhs/web/default.json'])
    expect(await get(B, 'auth/xhs/web/default.json')).toContain('newer')
    expect(await get(V, 'auth/xhs/web/default.json')).toContain('newer')
  })

  it('其他文件冲突：pull 取保险库的，push 取本地的', () => {
    const l = Buffer.from('l')
    const r = Buffer.from('r')
    expect(vault.resolveConflict('config.toml', l, r, 'pull')).toBe('remote')
    expect(vault.resolveConflict('config.toml', l, r, 'push')).toBe('local')
    expect(vault.resolveConflict('auth/xhs/web/_current', null, r, 'push')).toBe('remote')
  })

  it('设置 CATBUS_VAULT_KEY 时保险库里是密文；本地是明文；钥匙不对时跳过、不覆盖', async () => {
    process.env.CATBUS_VAULT_KEY = 'k1'
    await put(A, 'auth/xhs/web/default.json', cred('default', '2026-11-29T08:00:00+08:00', 'secret-cookie'))
    await run(A, 'push')
    const stored = (await get(V, 'auth/xhs/web/default.json'))!
    expect(stored.startsWith('CATBUSVAULT1:')).toBe(true)
    expect(stored).not.toContain('secret-cookie')
    await run(B, 'pull')
    expect(await get(B, 'auth/xhs/web/default.json')).toContain('secret-cookie')

    process.env.CATBUS_VAULT_KEY = 'wrong'
    const C = join(root, 'c')
    const r = await run(C, 'pull')
    expect(r.skipped).toEqual(['auth/xhs/web/default.json'])
    await run(C, 'push')
    expect(await get(V, 'auth/xhs/web/default.json')).toBe(stored)
  })

  it('保险库里已有明文、后来才设置钥匙：下次同步时加密', async () => {
    await put(A, 'config.toml', 'timeout = 10\n')
    await run(A, 'push')
    process.env.CATBUS_VAULT_KEY = 'k1'
    expect((await run(A, 'push')).pushed).toEqual(['config.toml'])
    expect((await get(V, 'config.toml'))!.startsWith('CATBUSVAULT1:')).toBe(true)
  })

  it('init 建标记文件并同步', async () => {
    on(A)
    await put(A, 'config.toml', 'timeout = 10\n')
    const r = await vault.init(V)
    expect(r.pushed).toEqual(['config.toml'])
    expect(await get(V, vault.MARKER)).not.toBeNull()
  })
})
