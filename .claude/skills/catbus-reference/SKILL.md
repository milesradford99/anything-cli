---
name: catbus-reference
description: catbus 每条命令的准确参数、选项取值、输出类型和对应的 MCP 工具名（由注册表生成，覆盖 16 个平台 418 条命令）。要调用 catbus 的某条具体命令、不确定参数怎么写、或通过 MCP（catbus-agent mcp）调用时读这里；怎么完成任务、平台有哪些坑见 catbus 技能。
---

# catbus 命令参数（生成）

> 由 `catbus-agent skills` 从注册表生成，不要手改。工作流和平台经验见 `.claude/skills/catbus/`。

## 两种调用方式

**CLI**：`catbus <platform> <resource> <action> [参数...] [选项...]`，stdout 只有一个 JSON 信封。

**MCP**：`catbus-agent mcp`（stdio）。默认是 5 个通用工具：`catbus_platforms` 找命令 → `catbus_describe` 查参数 → `catbus_run` 运行，另有 `catbus_accounts`、`catbus_guard`。
`catbus-agent mcp --tools full --platforms xhs,bilibili` 时每条命令一个工具，工具名见各平台文件（`<platform>_<resource>_<action>`）。

信封：`{ok, platform, endpoint, resource, action, account, data, page, error}`。输出里的 `id` / `url` 可以直接作为下一条命令的参数（小红书优先传 `url`，它带 `xsec_token`）。

## 结果太大时

- `--fields id,url,title,author.name` 只取需要的字段（点号进嵌套，经过数组作用到每个元素）；
- `--limit N` 控制条数，续翻用上次返回的 `page.cursor`；
- MCP 返回超过 400 KB 时会截掉列表尾部，信封里带 `truncated: {total, returned}`。

## 错误码怎么处理

| code | 退出码 | 怎么办 |
|---|---|---|
| `USAGE` / `UNSUPPORTED` | 2 | 按 `hint` 改参数；`UNSUPPORTED` 表示平台没有这个能力 |
| `CONFIRM_REQUIRED` | 2 | 危险操作，征得用户同意后加 `-y`（MCP 里 `yes: true`） |
| `AUTH_REQUIRED` / `AUTH_EXPIRED` | 3 | 请用户在终端运行 `hint` 里的登录命令（扫码、短信要人操作），不要自己尝试 |
| `NOT_IMPLEMENTED` | 4 | 还没实现，换别的命令 |
| `RISK_CONTROL` | 5 | **不要重试**。平台进入冷却期，把 `hint`（含验证链接）告诉用户 |
| `NETWORK` | 6 | 网络或代理问题，可以稍后重试一次 |
| `UPSTREAM` | 7 | 平台返回了业务错误，原始错误码在 `detail` |

## 风控冷却与限速

某个平台返回 `RISK_CONTROL` 后，这个平台进入冷却期（基数：captcha 30 分钟、rate_limit 15 分钟、blocked 120 分钟，其他 30 分钟；24 小时内再次触发时翻倍，最长 12 小时）。
冷却期内该平台的命令直接返回 `RISK_CONTROL`（`detail.cooldown: true`），不发请求。冷却只能由用户在完成验证后手动解除：`catbus-agent guard clear <platform>`；查看状态：`catbus-agent guard status`。
同一平台相邻两次调用之间会自动等待（各平台的间隔见下表的平台文件），不用自己 sleep。

## 平台

| id | 名称 | 别名 | 只读 / 全部 | 参数表 |
|---|---|---|---|---|
| `xhs` | 小红书 | `xiaohongshu` `rednote` | 32 / 41 | [platforms/xhs.md](platforms/xhs.md) |
| `douyin` | 抖音 | `dy` | 29 / 41 | [platforms/douyin.md](platforms/douyin.md) |
| `tiktok` | TikTok | `tt` | 36 / 53 | [platforms/tiktok.md](platforms/tiktok.md) |
| `bilibili` | B 站 | `bili` `b` | 29 / 56 | [platforms/bilibili.md](platforms/bilibili.md) |
| `kuaishou` | 快手 | `ks` | 26 / 30 | [platforms/kuaishou.md](platforms/kuaishou.md) |
| `weibo` | 微博 | `wb` | 9 / 12 | [platforms/weibo.md](platforms/weibo.md) |
| `xianyu` | 闲鱼 | `goofish` `xy` | 6 / 10 | [platforms/xianyu.md](platforms/xianyu.md) |
| `taobao` | 淘宝 | `tb` | 5 / 8 | [platforms/taobao.md](platforms/taobao.md) |
| `jd` | 京东 | `jingdong` | 17 / 19 | [platforms/jd.md](platforms/jd.md) |
| `x` | X | `twitter` | 12 / 31 | [platforms/x.md](platforms/x.md) |
| `youtube` | YouTube | `yt` | 26 / 42 | [platforms/youtube.md](platforms/youtube.md) |
| `12306` | 12306 铁路 |  | 6 / 7 | [platforms/12306.md](platforms/12306.md) |
| `jimeng` | 即梦 | `dreamina` | 2 / 3 | [platforms/jimeng.md](platforms/jimeng.md) |
| `maoyan` | 猫眼演出 |  | 6 / 7 | [platforms/maoyan.md](platforms/maoyan.md) |
| `mteam` | M-Team | `mt` `m-team` `mantou` | 15 / 19 | [platforms/mteam.md](platforms/mteam.md) |
| `discord` | Discord |  | 14 / 39 | [platforms/discord.md](platforms/discord.md) |

登录（`auth login`）不在参数表里：要人在终端里完成，用 `catbus <platform> auth login --help` 查看登录方式。
