#!/usr/bin/env node
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'

// fork（anything-cli）：catbus-agent —— 把 catbus 交给 AI Agent 用的外层入口。
//   catbus-agent mcp      启动 MCP 服务（stdio）
//   catbus-agent tools    列出交给 Agent 的命令目录（JSON）
//   catbus-agent guard    查看 / 解除风控冷却
//   catbus-agent skills   从注册表生成 Agent 技能
//   catbus-agent remote-exec  远程任务的执行端（配在 relay worker 里，见 docs/fork/remote.md）
//   catbus-agent remote       查看远程任务的本机策略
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

  catbus-agent remote-exec
      远程任务的执行端：stdin 为 {"argv": [...]}，按本机策略检查后执行 catbus，stdout 为信封。配在 relay worker 的执行器里
  catbus-agent remote check <catbus 命令...> | policy
      检查一条命令能不能远程执行 / 列出本机允许远程执行的命令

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
    case 'remote-exec': {
      const chunks: Buffer[] = []
      for await (const c of process.stdin) chunks.push(c as Buffer)
      const { remoteExec } = await import('./remote/exec.js')
      const { envelope, code } = await remoteExec(Buffer.concat(chunks).toString('utf8'))
      process.stdout.write(JSON.stringify(envelope) + '\n')
      return code
    }
    case 'remote': {
      const { checkArgv, loadPolicy, matchAllow, policyFile } = await import('./remote/policy.js')
      const [action, ...args] = rest
      try {
        const policy = await loadPolicy()
        if (action === 'check') {
          const c = checkArgv(args[0] === '--' ? args.slice(1) : args, policy)
          return print('remote', 'check', { allowed: true, platform: c.platform, command: c.command })
        }
        if (action === 'policy') {
          const { buildCatalog } = await import('./catalog.js')
          const allowed = buildCatalog({ readOnly: true })
            .filter((e) => !e.command.stream && (!policy.allow || policy.allow.some((p) => matchAllow(p, e.platform.id, e.command.resource, e.command.action))))
            .map((e) => `${e.platform.id} ${e.command.key}`)
          return print('remote', 'policy', { file: policyFile(), policy, commands: allowed.length, allowed })
        }
      } catch (e) {
        const err = e as { code?: string; message: string; hint?: string | null }
        return print('remote', action ?? null, null, { code: err.code ?? 'ERROR', message: err.message, hint: err.hint ?? null })
      }
      return print('remote', action ?? null, null, { code: 'USAGE', message: `未知的子命令：remote ${action ?? ''}`.trim(), hint: 'catbus-agent remote check <命令> | policy' })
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
