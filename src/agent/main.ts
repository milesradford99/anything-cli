#!/usr/bin/env node
// 和 catbus 一样：代理只能显式配置，加载 wreq-js 前关掉它对 HTTP(S)_PROXY 的读取（net check 会发请求）
process.env.NO_PROXY = process.env.no_proxy = '*,0.0.0.0/0,::/0'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'

// fork（anything-cli）：catbus-agent —— 把 catbus 交给 AI Agent 用的外层入口。
//   catbus-agent mcp      启动 MCP 服务（stdio）
//   catbus-agent tools    列出交给 Agent 的命令目录（JSON）
//   catbus-agent guard    查看 / 解除风控冷却
//   catbus-agent skills   从注册表生成 Agent 技能
//   catbus-agent vault    登录态保险库：把登录态同步到持久目录
//   catbus-agent proxy    按账号的代理
//   catbus-agent net      出口自检：IP、运营商、TLS 指纹
// 和 catbus 一样：stdout 只有 JSON（mcp 时只有协议消息），提示写到 stderr。

const HELP = `catbus-agent：把 catbus 交给 AI Agent 用

用法:
  catbus-agent mcp [--tools compact|full|both] [--platforms xhs,douyin] [--read-only] [--timeout 秒] [--max-output 字节]
      启动 MCP 服务（stdio）。默认 5 个通用工具；--tools full 时每条命令一个工具（配合 --platforms 控制数量）
  catbus-agent tools [--platforms ...] [--read-only] [--names]
      列出交给 Agent 的命令目录
  catbus-agent guard status
  catbus-agent guard clear [platform]
      查看 / 解除风控冷却（解除前请先在浏览器里完成平台的验证）
  catbus-agent skills [--out <目录>] [--check]
      从注册表生成 Agent 技能，默认写到 .claude/skills/catbus-reference/；--check 只检查是否最新

  catbus-agent vault status | sync | init [目录]
      登录态保险库（CATBUS_VAULT，默认 /mnt/project-files/catbus）。init 建目录并做第一次同步
  catbus-agent proxy list
  catbus-agent proxy set <platform> <account> <代理地址|direct>
  catbus-agent proxy unset <platform> <account>
      按账号的代理：--proxy > 账号代理 > <platform>.proxy > proxy。direct 表示这个账号不走代理
  catbus-agent net check [--platform p] [-a 账号] [--proxy url] [--expect CN]
      出口自检：平台会看到的 IP、运营商，TLS 指纹有没有被中途改写

在 Claude Code 里接入：
  claude mcp add catbus -- catbus-agent mcp
`

type Envelope = { ok: boolean; platform: null; endpoint: null; resource: string; action: string | null; account: null; data: unknown; page: null; error: unknown }

function print(resource: string, action: string | null, data: unknown, error: { code: string; message: string; hint?: string | null } | null = null): number {
  const env: Envelope = { ok: error == null, platform: null, endpoint: null, resource, action, account: null, data: error ? null : data, page: null, error: error ? { hint: null, detail: null, ...error } : null }
  process.stdout.write(JSON.stringify(env, null, process.stdout.isTTY ? 2 : undefined) + '\n')
  return error ? (error.code === 'USAGE' ? 2 : 1) : 0
}

const list = (v: unknown) => (typeof v === 'string' && v ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined)

async function proxyCommand(rest: string[]): Promise<number> {
  const proxy = await import('./proxy.js')
  const { checkAccountName } = await import('../core/auth-store.js')
  const { findPlatform } = await import('../platforms/index.js')
  const [action = 'list', platform, account, value, ...extra] = rest
  if (action === 'list') return print('proxy', action, await proxy.list())
  if (action !== 'set' && action !== 'unset') return print('proxy', action, null, { code: 'USAGE', message: `未知的子命令：proxy ${action}`, hint: 'catbus-agent proxy list | set <platform> <account> <url|direct> | unset <platform> <account>' })
  const need = action === 'set' ? 3 : 2
  const given = [platform, account, value].filter((v) => v != null).length
  if (given !== need || extra.length) return print('proxy', action, null, { code: 'USAGE', message: action === 'set' ? '用法：proxy set <platform> <account> <代理地址|direct>' : '用法：proxy unset <platform> <account>' })
  const id = findPlatform(platform!)?.id
  if (!id) return print('proxy', action, null, { code: 'USAGE', message: `未知的平台：${platform}`, hint: 'catbus platforms' })
  checkAccountName(account!)
  return print('proxy', action, action === 'set' ? await proxy.set(id, account!, value!) : await proxy.unset(id, account!))
}

async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv
  if (cmd == null || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    process.stdout.write(HELP)
    return 0
  }
  switch (cmd) {
    case 'mcp': {
      const { values } = parseArgs({
        args: rest,
        options: { tools: { type: 'string' }, platforms: { type: 'string' }, 'read-only': { type: 'boolean' }, timeout: { type: 'string' }, 'max-output': { type: 'string' } },
        strict: true,
      })
      const mode = (values.tools ?? 'compact') as 'compact' | 'full' | 'both'
      if (!['compact', 'full', 'both'].includes(mode)) throw new Error('--tools 取 compact、full 或 both')
      const { createTools } = await import('./tools.js')
      const { McpServer } = await import('./mcp.js')
      const tools = createTools({
        mode,
        platforms: list(values.platforms),
        readOnly: values['read-only'] ?? false,
        timeout: values.timeout ? Number(values.timeout) * 1000 : undefined,
        maxOutput: values['max-output'] ? Number(values['max-output']) : undefined,
      })
      process.stderr.write(`[catbus-agent] MCP 服务已启动（stdio），${tools.length} 个工具\n`)
      await new McpServer({ tools }).serve()
      return 0
    }
    case 'tools': {
      const { values } = parseArgs({ args: rest, options: { platforms: { type: 'string' }, 'read-only': { type: 'boolean' }, names: { type: 'boolean' } }, strict: true })
      const { buildCatalog, inputSchema, describe } = await import('./catalog.js')
      const catalog = buildCatalog({ platforms: list(values.platforms), readOnly: values['read-only'] })
      const data = values.names
        ? catalog.map((e) => e.name)
        : catalog.map((e) => ({ name: e.name, platform: e.platform.id, command: e.command.key, read_only: e.readOnly, destructive: e.destructive, description: describe(e), input_schema: inputSchema(e) }))
      return print('tools', null, data)
    }
    case 'guard': {
      const guard = await import('./guard.js')
      const [action = 'status', platform, ...extra] = rest
      if (extra.length) return print('guard', action, null, { code: 'USAGE', message: `多余的参数：${extra.join(' ')}` })
      if (action === 'status') return print('guard', action, { enabled: guard.enabled(), file: guard.guardFile(), platforms: await guard.status() })
      if (action === 'clear') {
        const { findPlatform } = await import('../platforms/index.js')
        const id = platform == null ? undefined : (findPlatform(platform)?.id ?? null)
        if (id === null) return print('guard', action, null, { code: 'USAGE', message: `未知的平台：${platform}`, hint: 'catbus platforms' })
        return print('guard', action, { cleared: await guard.clear(id) })
      }
      return print('guard', action, null, { code: 'USAGE', message: `未知的子命令：guard ${action}`, hint: 'catbus-agent guard status | clear [platform]' })
    }
    case 'vault': {
      const vault = await import('./vault.js')
      const [action = 'status', dir, ...extra] = rest
      if (extra.length || (dir != null && action !== 'init')) return print('vault', action, null, { code: 'USAGE', message: `多余的参数：${[dir, ...extra].filter(Boolean).join(' ')}` })
      if (action === 'status') return print('vault', action, await vault.status())
      if (action === 'init') return print('vault', action, await vault.init(dir))
      if (action === 'sync') {
        const pulled = await vault.sync('pull')
        if (pulled == null) return print('vault', action, null, { code: 'USAGE', message: '没有启用登录态保险库', hint: 'catbus-agent vault init，或设置 CATBUS_VAULT=<目录>' })
        return print('vault', action, vault.merge(pulled, (await vault.sync('push'))!))
      }
      return print('vault', action, null, { code: 'USAGE', message: `未知的子命令：vault ${action}`, hint: 'catbus-agent vault status | sync | init [目录]' })
    }
    case 'proxy': {
      // 账号代理随登录态保险库同步：读之前拉一次，改完推一次
      const vault = await import('./vault.js')
      await vault.hook('pull', rest)
      try {
        return await proxyCommand(rest)
      } finally {
        if (rest[0] === 'set' || rest[0] === 'unset') await vault.hook('push', rest)
      }
    }
    case 'net': {
      const [action = 'check', ...args] = rest
      if (action !== 'check') return print('net', action, null, { code: 'USAGE', message: `未知的子命令：net ${action}`, hint: 'catbus-agent net check' })
      const { values } = parseArgs({ args, options: { platform: { type: 'string' }, account: { type: 'string', short: 'a' }, proxy: { type: 'string' }, expect: { type: 'string' } }, strict: true })
      const { findPlatform } = await import('../platforms/index.js')
      const id = values.platform == null ? undefined : findPlatform(values.platform)?.id
      if (values.platform != null && !id) return print('net', action, null, { code: 'USAGE', message: `未知的平台：${values.platform}`, hint: 'catbus platforms' })
      await (await import('./vault.js')).hook('pull', rest)
      const { netCheck } = await import('./netcheck.js')
      const r = await netCheck({ platform: id, account: values.account ?? null, proxy: values.proxy, expectCountry: values.expect })
      for (const w of r.warnings) process.stderr.write(`[catbus-agent] 警告：${w}\n`)
      const { closeTransports } = await import('../core/http.js')
      await closeTransports()
      return print('net', action, r)
    }
    case 'skills': {
      const { values } = parseArgs({ args: rest, options: { out: { type: 'string' }, check: { type: 'boolean' } }, strict: true })
      const { generateSkill, SKILL_DIR } = await import('./skills.js')
      const { PACKAGE_ROOT } = await import('../core/paths.js')
      const out = resolve(values.out ?? join(PACKAGE_ROOT, SKILL_DIR))
      const files = generateSkill()
      const stale: string[] = []
      for (const [rel, content] of files) {
        const file = join(out, rel)
        const old = await readFile(file, 'utf8').catch(() => null)
        if (old === content) continue
        stale.push(rel)
        if (!values.check) {
          await mkdir(dirname(file), { recursive: true })
          await writeFile(file, content)
        }
      }
      // 平台被移除时，删掉多出来的平台文件
      const existing = await readdir(join(out, 'platforms')).catch(() => [] as string[])
      for (const f of existing) {
        const rel = `platforms/${f}`
        if (files.has(rel)) continue
        stale.push(rel)
        if (!values.check) await rm(join(out, rel))
      }
      if (values.check && stale.length) {
        return print('skills', 'check', null, { code: 'ERROR', message: `技能不是最新的：${stale.join('、')}`, hint: 'catbus-agent skills' })
      }
      return print('skills', values.check ? 'check' : null, { dir: relative(process.cwd(), out) || '.', files: files.size, changed: stale })
    }
  }
  return print(cmd, null, null, { code: 'USAGE', message: `未知的命令：${cmd}`, hint: 'catbus-agent --help' })
}

process.stdout.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EPIPE') process.exit(0)
  throw err
})

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (err) {
  process.exitCode = print(process.argv[2] ?? 'catbus-agent', null, null, { code: 'USAGE', message: err instanceof Error ? err.message : String(err), hint: 'catbus-agent --help' })
}
