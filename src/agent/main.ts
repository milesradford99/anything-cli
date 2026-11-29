#!/usr/bin/env node
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'

// fork（anything-cli）：catbus-agent —— 把 catbus 交给 AI Agent 用的外层入口。
//   catbus-agent mcp      启动 MCP 服务（stdio）
//   catbus-agent tools    列出交给 Agent 的命令目录（JSON）
//   catbus-agent guard    查看 / 解除风控冷却
//   catbus-agent skills   从注册表生成 Agent 技能
//   catbus-agent remote   远程任务：云端提交、取结果（以私有 GitHub 仓库为总线，见 docs/fork/remote.md）
//   catbus-agent worker   本机 worker：执行云端提交的远程任务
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

  catbus-agent remote keygen | init [--bus gh:<owner>/<repo>] [--target <名字>]
  catbus-agent remote run [--remote gh:<owner>/<repo>[#target]] [--remote-timeout 秒] [--remote-async] <catbus 命令...>
  catbus-agent remote get <gh:owner/repo#号>
  catbus-agent remote check <catbus 命令...> | policy
      远程任务：在云端提交命令，由本机 worker 执行（等同于 catbus <命令> --remote ...）
  catbus-agent worker [--bus gh:<owner>/<repo>] [--target <名字>] [--interval 秒] [--timeout 秒] [--once]
      本机 worker：轮询总线，只执行签名正确、本机允许的读取类命令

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
    case 'remote':
      return (await import('./remote/cli.js')).remoteCommand(rest, print)
    case 'worker':
      return (await import('./remote/cli.js')).workerCommand(rest, print)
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
