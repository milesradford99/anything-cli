import { describeOption, flagName } from '../core/options.js'
import { PLATFORMS } from '../platforms/index.js'
import { buildCatalog, type CatalogEntry, PAGING_KEYS } from './catalog.js'
import { COOLDOWN_MINUTES, DEFAULT_INTERVAL, INTERVALS } from './guard.js'

// fork（anything-cli）：从注册表生成 Agent 技能（hub-and-spoke，沿用 enterprise-cli 的做法）。
//   SKILL.md            总纲：怎么调用（CLI / MCP）、信封、错误码、风控冷却、按平台路由
//   platforms/<id>.md   这个平台每条已实现命令的完整参数表
// 上游手写的 .claude/skills/catbus 讲“怎么做事”（工作流、平台的坑），这里只放由注册表算出的“参数是什么”，两者互补、不冲突。
// 生成结果进版本控制；tests/agent/skills.test.ts 检查它与注册表一致（上游新增命令后重新运行 catbus-agent skills）。

export const SKILL_NAME = 'catbus-reference'
export const SKILL_DIR = `.claude/skills/${SKILL_NAME}`

const esc = (s: string) => s.replaceAll('|', '\\|').replaceAll('\n', ' ')

function usage(e: CatalogEntry): string {
  const c = e.command
  const args = c.args.map((a) => (a.optional ? `[${a.name}]` : `<${a.name}>`)).join(' ')
  return `catbus ${e.platform.id} ${c.key}${args ? ' ' + args : ''}`
}

function optionRows(e: CatalogEntry): string[] {
  const rows: string[] = []
  for (const [k, s] of Object.entries(e.command.options)) {
    if (PAGING_KEYS.has(k)) continue
    const info = describeOption(s)
    const type = info.values ? info.values.map((v) => `\`${v}\``).join(' \\| ') : info.kind === 'array' ? 'string（可重复）' : info.kind
    const dflt = info.default !== undefined ? `\`${String(info.default)}\`` : info.required ? '**必填**' : ''
    rows.push(`| \`--${flagName(k)}\` | ${type} | ${dflt} | ${esc(info.description ?? '')} |`)
  }
  return rows
}

function commandSection(e: CatalogEntry): string {
  const c = e.command
  const tags = [
    e.readOnly ? '只读' : e.destructive ? '**危险操作，需 `-y`**' : '写操作',
    c.auth === 'required' ? '需要登录' : '可免登录',
    c.paged ? '分页' : null,
    c.stream ? '长连接（jsonl）' : null,
  ].filter(Boolean)
  const lines = [`### ${c.key}`, '', `${c.summary}。${tags.join(' · ')}。输出 \`${c.output}\`。MCP 工具 \`${e.name}\`。`, '', '```', usage(e), '```']
  if (c.args.length) {
    lines.push('', ...c.args.map((a) => `- \`${a.name}\`${a.optional ? '（可选' + (a.default ? `，默认 \`${a.default}\`` : '') + '）' : ''}：${a.summary}`))
  }
  const rows = optionRows(e)
  if (rows.length) lines.push('', '| 选项 | 取值 | 默认 | 说明 |', '|---|---|---|---|', ...rows)
  if (c.note) lines.push('', `> ${esc(c.note)}`)
  return lines.join('\n')
}

function platformFile(id: string, entries: CatalogEntry[]): string {
  const p = entries[0]!.platform
  const read = entries.filter((e) => e.readOnly)
  const write = entries.filter((e) => !e.readOnly)
  const toc = (list: CatalogEntry[]) => list.map((e) => `\`${e.command.key}\``).join('、') || '无'
  return [
    `# ${p.name}（${id}）命令参数`,
    '',
    '> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/' + id + '.md`。',
    '',
    `别名：${p.aliases.length ? p.aliases.map((a) => `\`${a}\``).join('、') : '无'}。{item} 在这里指「${p.item}」。默认端 \`${p.defaultEndpoint}\`。` +
      `限速：相邻调用至少间隔 ${(INTERVALS[id] ?? DEFAULT_INTERVAL) / 1000} 秒。`,
    '',
    `- 只读（${read.length}）：${toc(read)}`,
    `- 写入（${write.length}）：${toc(write)}`,
    '',
    '分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。',
    '',
    entries.map(commandSection).join('\n\n'),
    '',
  ].join('\n')
}

function hub(byPlatform: Map<string, CatalogEntry[]>): string {
  const rows = [...byPlatform].map(([id, list]) => {
    const p = list[0]!.platform
    return `| \`${id}\` | ${p.name} | ${p.aliases.map((a) => `\`${a}\``).join(' ')} | ${list.filter((e) => e.readOnly).length} / ${list.length} | [platforms/${id}.md](platforms/${id}.md) |`
  })
  const total = [...byPlatform.values()].reduce((n, l) => n + l.length, 0)
  const cool = Object.entries(COOLDOWN_MINUTES).map(([k, m]) => `${k} ${m} 分钟`).join('、')
  return `---
name: ${SKILL_NAME}
description: catbus 每条命令的准确参数、选项取值、输出类型和对应的 MCP 工具名（由注册表生成，覆盖 ${byPlatform.size} 个平台 ${total} 条命令）。要调用 catbus 的某条具体命令、不确定参数怎么写、或通过 MCP（catbus-agent mcp）调用时读这里；怎么完成任务、平台有哪些坑见 catbus 技能。
---

# catbus 命令参数（生成）

> 由 \`catbus-agent skills\` 从注册表生成，不要手改。工作流和平台经验见 \`.claude/skills/catbus/\`。

## 两种调用方式

**CLI**：\`catbus <platform> <resource> <action> [参数...] [选项...]\`，stdout 只有一个 JSON 信封。

**MCP**：\`catbus-agent mcp\`（stdio）。默认是 5 个通用工具：\`catbus_platforms\` 找命令 → \`catbus_describe\` 查参数 → \`catbus_run\` 运行，另有 \`catbus_accounts\`、\`catbus_guard\`。
\`catbus-agent mcp --tools full --platforms xhs,bilibili\` 时每条命令一个工具，工具名见各平台文件（\`<platform>_<resource>_<action>\`）。

信封：\`{ok, platform, endpoint, resource, action, account, data, page, error}\`。输出里的 \`id\` / \`url\` 可以直接作为下一条命令的参数（小红书优先传 \`url\`，它带 \`xsec_token\`）。

## 结果太大时

- \`--fields id,url,title,author.name\` 只取需要的字段（点号进嵌套，经过数组作用到每个元素）；
- \`--limit N\` 控制条数，续翻用上次返回的 \`page.cursor\`；
- MCP 返回超过 400 KB 时会截掉列表尾部，信封里带 \`truncated: {total, returned}\`。

## 错误码怎么处理

| code | 退出码 | 怎么办 |
|---|---|---|
| \`USAGE\` / \`UNSUPPORTED\` | 2 | 按 \`hint\` 改参数；\`UNSUPPORTED\` 表示平台没有这个能力 |
| \`CONFIRM_REQUIRED\` | 2 | 危险操作，征得用户同意后加 \`-y\`（MCP 里 \`yes: true\`） |
| \`AUTH_REQUIRED\` / \`AUTH_EXPIRED\` | 3 | 请用户在终端运行 \`hint\` 里的登录命令（扫码、短信要人操作），不要自己尝试 |
| \`NOT_IMPLEMENTED\` | 4 | 还没实现，换别的命令 |
| \`RISK_CONTROL\` | 5 | **不要重试**。平台进入冷却期，把 \`hint\`（含验证链接）告诉用户 |
| \`NETWORK\` | 6 | 网络或代理问题，可以稍后重试一次 |
| \`UPSTREAM\` | 7 | 平台返回了业务错误，原始错误码在 \`detail\` |

## 风控冷却与限速

某个平台返回 \`RISK_CONTROL\` 后，这个平台进入冷却期（基数：${cool}，其他 30 分钟；24 小时内再次触发时翻倍，最长 12 小时）。
冷却期内该平台的命令直接返回 \`RISK_CONTROL\`（\`detail.cooldown: true\`），不发请求。冷却只能由用户在完成验证后手动解除：\`catbus-agent guard clear <platform>\`；查看状态：\`catbus-agent guard status\`。
同一平台相邻两次调用之间会自动等待（各平台的间隔见下表的平台文件），不用自己 sleep。

## 平台

| id | 名称 | 别名 | 只读 / 全部 | 参数表 |
|---|---|---|---|---|
${rows.join('\n')}

登录（\`auth login\`）不在参数表里：要人在终端里完成，用 \`catbus <platform> auth login --help\` 查看登录方式。
`
}

/** 生成技能的全部文件：相对技能目录的路径 → 内容。 */
export function generateSkill(): Map<string, string> {
  const catalog = buildCatalog()
  const byPlatform = new Map<string, CatalogEntry[]>()
  for (const p of PLATFORMS) {
    const list = catalog.filter((e) => e.platform.id === p.id)
    if (list.length) byPlatform.set(p.id, list)
  }
  const files = new Map<string, string>([['SKILL.md', hub(byPlatform)]])
  for (const [id, list] of byPlatform) files.set(`platforms/${id}.md`, platformFile(id, list))
  return files
}
