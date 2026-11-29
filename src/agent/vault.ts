// fork（anything-cli）：登录态保险库 —— 把 CATBUS_HOME 里的登录态和配置同步到一个持久目录。
//
// 用在临时环境（云端沙箱、CI、容器）里：数据目录 CATBUS_HOME 留在本地（快、权限 0600、支持硬链接），
// 每次运行 catbus 前后和保险库做一次三方同步，换一台机器、开一个新线程时登录态还在。
// 同步的只有：config.toml、auth/**、agent/proxy.json。cache/ 不同步（可随时删除，而且很大）。
//
// 保险库目录：
//   CATBUS_VAULT=<目录>          显式指定；CATBUS_VAULT=off 关闭
//   未设置时，若 /mnt/project-files/catbus/.catbus-vault 存在则用这个目录（Claude 项目的共享文件夹）
// 加密：设置 CATBUS_VAULT_KEY 时，保险库里的文件用 AES-256-GCM 加密；本地文件仍是明文。
//
// 冲突：本地和保险库里同一个文件自上次同步以来都改过时，凭证文件取 updated_at 较新的；其他文件
// 运行前取保险库的、运行后取本地的。同步失败只在 stderr 提示，不影响命令本身。

import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, rmdir, stat } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { readTextIfExists, writeFileAtomic } from '../core/fsutil.js'
import { catbusHome } from '../core/paths.js'

export const DEFAULT_VAULT = '/mnt/project-files/catbus'
export const MARKER = '.catbus-vault'
const MAGIC = 'CATBUSVAULT1:'
const SYNCED_FILES = ['config.toml', 'agent/proxy.json']
const SYNCED_DIRS = ['auth']

export type Phase = 'pull' | 'push'

export interface SyncResult {
  vault: string
  encrypted: boolean
  pulled: string[]
  pushed: string[]
  deleted: string[]
  conflicts: string[]
  skipped: string[]
}

interface Base {
  schema: 1
  vault: string
  synced_at: string | null
  files: Record<string, string>
}

/** 保险库目录；没有启用时为 null。 */
export function vaultDir(): string | null {
  const env = process.env.CATBUS_VAULT
  let dir: string | null = null
  if (env != null && env !== '') {
    if (['off', '0', 'false', 'no'].includes(env.toLowerCase())) return null
    dir = resolve(env)
  } else if (!process.env.VITEST && existsSync(join(DEFAULT_VAULT, MARKER))) dir = DEFAULT_VAULT // 测试里只认显式设置
  if (dir == null) return null
  // 保险库就是数据目录本身时不需要同步
  return resolve(dir) === resolve(catbusHome()) ? null : dir
}

function baseFile(): string {
  return join(catbusHome(), 'cache', 'agent', 'vault-base.json')
}

function lockDir(): string {
  return join(catbusHome(), 'cache', 'agent', 'vault.lock')
}

// ---------------------------------------------------------------- 加密

let keyCache: { raw: string; key: Buffer } | null = null

function vaultKey(): Buffer | null {
  const raw = process.env.CATBUS_VAULT_KEY
  if (!raw) return null
  if (keyCache?.raw !== raw) keyCache = { raw, key: scryptSync(raw, 'catbus-vault-v1', 32) }
  return keyCache.key
}

export function encrypt(plain: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.from(MAGIC + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64') + '\n')
}

export function decrypt(stored: Buffer, key: Buffer | null): Buffer {
  const text = stored.toString('utf8')
  if (!text.startsWith(MAGIC)) return stored
  if (!key) throw new VaultError('保险库里的文件是加密的，需要设置 CATBUS_VAULT_KEY')
  const raw = Buffer.from(text.slice(MAGIC.length).trim(), 'base64')
  const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
  decipher.setAuthTag(raw.subarray(12, 28))
  try {
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()])
  } catch {
    throw new VaultError('解不开保险库里的文件：CATBUS_VAULT_KEY 不对，或者文件损坏了')
  }
}

class VaultError extends Error {}

// ---------------------------------------------------------------- 文件

const hash = (b: Buffer | null) => (b == null ? null : createHash('sha256').update(b).digest('hex'))

async function readMaybe(file: string): Promise<Buffer | null> {
  try {
    return await readFile(file)
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || code === 'EISDIR') return null
    throw err
  }
}

/** 根目录下要同步的文件（相对路径，用 / 分隔）。临时文件不算。 */
async function listSynced(root: string): Promise<string[]> {
  const out: string[] = []
  for (const f of SYNCED_FILES) if ((await stat(join(root, f)).catch(() => null))?.isFile()) out.push(f)
  for (const d of SYNCED_DIRS) {
    const entries = await readdir(join(root, d), { recursive: true, withFileTypes: true }).catch(() => [])
    for (const e of entries) {
      if (!e.isFile() || e.name.endsWith('.tmp')) continue
      const parent = (e as unknown as { parentPath?: string; path?: string }).parentPath ?? (e as unknown as { path: string }).path
      out.push(relative(root, join(parent, e.name)).split(sep).join('/'))
    }
  }
  return out
}

/** 删掉文件，再顺手删掉因此变空的上级目录（不超出同步范围）。 */
async function removeFile(root: string, rel: string): Promise<void> {
  await rm(join(root, rel), { force: true })
  let dir = dirname(rel)
  while (dir !== '.' && dir !== '') {
    try {
      await rmdir(join(root, dir))
    } catch {
      break
    }
    dir = dirname(dir)
  }
}

function updatedAt(b: Buffer | null): number {
  if (b == null) return -Infinity
  try {
    const t = Date.parse((JSON.parse(b.toString('utf8')) as { updated_at?: string }).updated_at ?? '')
    return Number.isFinite(t) ? t : -Infinity
  } catch {
    return -Infinity
  }
}

/** 两边都改过：凭证取 updated_at 较新的；其他文件 pull 时取保险库的、push 时取本地的。删除和修改冲突时保留修改。 */
export function resolveConflict(rel: string, local: Buffer | null, remote: Buffer | null, phase: Phase): 'local' | 'remote' {
  if (local == null) return 'remote'
  if (remote == null) return 'local'
  if (rel.startsWith('auth/') && rel.endsWith('.json')) {
    const l = updatedAt(local)
    const r = updatedAt(remote)
    if (l !== r) return l > r ? 'local' : 'remote'
  }
  return phase === 'pull' ? 'remote' : 'local'
}

async function readBase(vault: string): Promise<Base> {
  const text = await readTextIfExists(baseFile()).catch(() => null)
  if (text) {
    try {
      const b = JSON.parse(text) as Base
      if (b?.schema === 1 && b.vault === vault && b.files && typeof b.files === 'object') return b
    } catch {}
  }
  return { schema: 1, vault, synced_at: null, files: {} }
}

async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const dir = lockDir()
  await mkdir(dirname(dir), { recursive: true, mode: 0o700 })
  let locked = false
  for (let i = 0; i < 100 && !locked; i++) {
    try {
      await mkdir(dir)
      locked = true
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') break
      // 持锁的进程崩了：30 秒以上的锁当作过期
      const s = await stat(dir).catch(() => null)
      if (s && Date.now() - s.mtimeMs > 30_000) await rm(dir, { recursive: true, force: true })
      else await sleep(50)
    }
  }
  try {
    return await fn()
  } finally {
    if (locked) await rm(dir, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- 同步

/**
 * 三方同步：和上次同步时（base）比，只有一边变了就把变化带到另一边；两边都变了按 resolveConflict。
 * 保险库没有启用时返回 null。
 */
export async function sync(phase: Phase, vault = vaultDir()): Promise<SyncResult | null> {
  if (vault == null) return null
  const home = catbusHome()
  const key = vaultKey()
  const result: SyncResult = { vault, encrypted: key != null, pulled: [], pushed: [], deleted: [], conflicts: [], skipped: [] }
  await mkdir(vault, { recursive: true, mode: 0o700 })
  return withLock(async () => {
    const base = await readBase(vault)
    const names = new Set([...(await listSynced(home)), ...(await listSynced(vault)), ...Object.keys(base.files)])
    const writeLocal = (rel: string, data: Buffer) => writeFileAtomic(join(home, rel), data)
    const writeRemote = (rel: string, data: Buffer) => writeFileAtomic(join(vault, rel), key ? encrypt(data, key) : data)
    for (const rel of [...names].sort()) {
      let remote: Buffer | null
      try {
        const stored = await readMaybe(join(vault, rel))
        remote = stored == null ? null : decrypt(stored, key)
      } catch (err) {
        if (!(err instanceof VaultError)) throw err
        result.skipped.push(rel)
        continue
      }
      const local = await readMaybe(join(home, rel))
      // 本地是明文，但保险库启用了加密而文件还是明文时，推一次把它加密
      const plainInVault = key != null && remote != null && !(await readMaybe(join(vault, rel)))!.toString('utf8').startsWith(MAGIC)
      const hl = hash(local)
      const hr = hash(remote)
      const hb = base.files[rel] ?? null
      let winner: 'local' | 'remote' | null = null
      if (hl === hr) winner = plainInVault ? 'local' : null
      else if (hr === hb) winner = 'local'
      else if (hl === hb) winner = 'remote'
      else {
        winner = resolveConflict(rel, local, remote, phase)
        result.conflicts.push(rel)
      }
      if (winner === 'local' && (hl !== hr || plainInVault)) {
        if (local == null) (await removeFile(vault, rel), result.deleted.push(rel))
        else (await writeRemote(rel, local), result.pushed.push(rel))
      } else if (winner === 'remote' && hl !== hr) {
        if (remote == null) (await removeFile(home, rel), result.deleted.push(rel))
        else (await writeLocal(rel, remote), result.pulled.push(rel))
      }
      const final = winner === 'remote' ? hr : hl
      if (final == null) delete base.files[rel]
      else base.files[rel] = final
    }
    base.synced_at = new Date().toISOString()
    await writeFileAtomic(baseFile(), JSON.stringify(base, null, 2) + '\n')
    return result
  })
}

/** 只读：保险库在哪、有没有加密、上次同步的时间、两边各有多少文件。 */
export async function status(): Promise<Record<string, unknown>> {
  const vault = vaultDir()
  if (vault == null) return { enabled: false, vault: null, home: catbusHome(), hint: `设置 CATBUS_VAULT=<目录>，或运行 catbus-agent vault init` }
  const base = await readBase(vault)
  return {
    enabled: true,
    vault,
    home: catbusHome(),
    encrypted: vaultKey() != null,
    synced_at: base.synced_at,
    local_files: (await listSynced(catbusHome())).length,
    vault_files: (await listSynced(vault)).length,
  }
}

/** 建保险库目录和标记文件，再做一次同步（先拉后推）。 */
export async function init(dir: string | undefined): Promise<SyncResult> {
  const vault = resolve(dir ?? process.env.CATBUS_VAULT ?? DEFAULT_VAULT)
  if (vault === resolve(catbusHome())) throw new Error('保险库不能就是数据目录 CATBUS_HOME 本身')
  await mkdir(vault, { recursive: true, mode: 0o700 })
  await writeFileAtomic(join(vault, MARKER), '这是 catbus 的登录态保险库，见 docs/fork/README.md 的「登录态保险库」。\n')
  return merge((await sync('pull', vault))!, (await sync('push', vault))!)
}

/** 两次同步（pull、push）的结果合在一起。 */
export function merge(a: SyncResult, b: SyncResult): SyncResult {
  const u = (x: string[], y: string[]) => [...new Set([...x, ...y])]
  return { ...b, pulled: u(a.pulled, b.pulled), pushed: u(a.pushed, b.pushed), deleted: u(a.deleted, b.deleted), conflicts: u(a.conflicts, b.conflicts), skipped: u(a.skipped, b.skipped) }
}

const SKIP_ARGS = new Set(['version', '--version', 'help', '--help', '-h'])

/**
 * catbus 进程的钩子（src/cli/main.ts）：运行前 pull、运行后 push。
 * 不碰数据的命令（version、help、不带参数）跳过；任何失败只提示一行，不影响命令。
 */
export async function hook(phase: Phase, argv: string[]): Promise<void> {
  if (argv.length === 0 || SKIP_ARGS.has(argv[0]!) || argv.includes('--dry-run')) return
  try {
    const r = await sync(phase)
    if (r && r.skipped.length) process.stderr.write(`[catbus] 保险库里有 ${r.skipped.length} 个加密文件解不开，已跳过：检查 CATBUS_VAULT_KEY\n`)
  } catch (err) {
    process.stderr.write(`[catbus] 登录态保险库同步失败（${phase}）：${err instanceof Error ? err.message : String(err)}\n`)
  }
}
