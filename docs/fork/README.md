# anything-cli：catbus 的 Agent 外层

本仓库 fork 自 [cv-cat/catbus](https://github.com/cv-cat/catbus)（MIT）。catbus 负责平台本身：签名还原、登录、多账号、代理、统一的 JSON 信封。
这个 fork 在它外面加一层，让 AI Agent 用起来更顺手、更安全，思路来自 enterprise-cli（一份元数据同时生成 CLI / MCP / Skills、启动速度守护、原生分发）。

**原则：上游的目录一律不改。** 新能力都在 fork 自己的目录里，对上游文件的改动只有几处、共十几行，见「接缝」。这样同步上游时几乎不会冲突。

## 加了什么

| 能力 | 入口 | 说明 |
|---|---|---|
| MCP 服务 | `catbus-agent mcp` | stdio 传输。工具从 catbus 的注册表反射出来，上游加命令时自动出现 |
| 风控冷却与限速 | 自动生效；`catbus-agent guard status\|clear` | 遇到 `RISK_CONTROL` 后该平台冷却，冷却期内不发请求；同平台相邻调用自动拉开间隔 |
| Skills 生成 | `npm run gen:skills` | 从注册表生成 `.claude/skills/catbus-reference/`：每条命令的准确参数表 |
| 命令目录 | `catbus-agent tools` | 交给 Agent 的全部命令及其 JSON Schema |
| 启动基准 | `npm run bench:startup` | 冷启动 p50 / p95，可加 `--max-p95` 接进 CI |
| 便携包 | `node scripts/agent/build-portable.mjs` | 自带 Node 运行时，解压即用，不用装 Node |
| 登录态保险库 | `CATBUS_VAULT`；`catbus-agent vault status\|sync\|init` | 在临时环境（云端沙箱、CI、容器）里把登录态和配置同步到持久目录，可加密 |
| 按账号的代理 | `catbus-agent proxy list\|set\|unset` | 同一平台的不同账号走不同出口；优先级 `--proxy` > 账号 > 平台 > 全局 |
| 出口自检 | `catbus-agent net check` | 平台会看到的 IP、运营商，TLS 指纹有没有被中途改写 |

统一 JSON 输出、zod 校验、命令懒加载、细分的错误码（`AUTH_EXPIRED`、`RISK_CONTROL` 等）catbus 本身已经有了，这里直接复用，没有另起一套。

## MCP

### 接入

```bash
npm i -g .                      # 或用便携包里的 bin/catbus-agent
claude mcp add catbus -- catbus-agent mcp
```

Claude Desktop / Cursor 等客户端的配置：

```json
{ "mcpServers": { "catbus": { "command": "catbus-agent", "args": ["mcp"] } } }
```

登录要先在终端里完成：`catbus xhs auth login`（扫码、短信需要人操作，MCP 不代为登录）。

### 两种工具集

catbus 有四百多条已实现的命令，全部列成工具会占掉 Agent 很大一块上下文，所以默认只给 5 个通用工具：

| 工具 | 作用 |
|---|---|
| `catbus_platforms` | 列平台；给 `platform` 时列这个平台的全部命令 |
| `catbus_describe` | 一条命令的参数（JSON Schema）、输出类型、是否只读 / 危险 |
| `catbus_run` | 运行：`{platform, command, args, options, account, fields, raw, dry_run, yes}` |
| `catbus_accounts` | 已登录的账号 |
| `catbus_guard` | 风控冷却状态（只读，解除冷却必须由人在终端里做） |

只用少数几个平台时，可以把命令直接展开成工具（`<platform>_<resource>_<action>`，即 AGENTS 7.6 预留的命名）：

```bash
catbus-agent mcp --tools full --platforms xhs,bilibili     # 每条命令一个工具
catbus-agent mcp --tools both                               # 两种都要
catbus-agent mcp --read-only                                # 只开放读取类命令
catbus-agent mcp --timeout 300 --max-output 800000          # 单次调用超时（秒）、返回上限（字节）
```

### 安全边界

- 不暴露 `auth login`（要人操作）和 `auth logout`（删除本地凭证）。
- 需要确认的危险操作（删除、撤回、B 站投币等，AGENTS 4.11）必须带 `yes: true`，工具描述里要求 Agent 先征得用户同意；`--read-only` 时这些命令根本不出现。
- 长连接（`live listen` 等）在 MCP 里必须有时长：默认 30 秒，最长 5 分钟，收集到的事件一次返回。
- 结果超过上限时截掉列表尾部，信封里带 `truncated: {total, returned}`，提示 Agent 用 `fields` / `limit` 缩小结果。
- 同一平台的调用排队执行，不同平台并行。

### 实现方式

每次 `tools/call` 在子进程里运行一次 `catbus ... -o json`，返回 stdout 上的信封（`src/agent/runner.ts`）。没有在进程内调用 dispatch：

- 只依赖 catbus 的公开契约（argv 和信封），上游重构 dispatch 不影响这里；
- 一次调用卡死或崩溃不会拖垮 MCP 服务，超时、取消（`notifications/cancelled`）时直接结束子进程；
- 子进程的 stdin 是空的，登录相关的流程走非交互分支，不会和 MCP 的 stdio 抢输入。

代价是每次调用多一次 Node 启动，实测约 120ms（见「启动基准」），相对于平台接口本身的耗时可以忽略。

MCP 协议（initialize、ping、tools/list、tools/call、取消通知）是自己实现的（`src/agent/mcp.ts`，约 170 行），没有引入 `@modelcontextprotocol/sdk`，这样不用改上游的 `package-lock.json`。需要 Streamable HTTP 传输时再加。

## 风控冷却与限速

`src/agent/guard.ts`。对 CLI 和 MCP 同样生效（挂在 dispatch 里，见「接缝」）。

- **冷却**：某个平台的命令返回 `RISK_CONTROL`，这个平台进入冷却。基数按 `detail.kind`：`captcha` 30 分钟、`rate_limit` 15 分钟、`blocked` 2 小时，其他 30 分钟；24 小时内再次触发翻倍，最长 12 小时。冷却期内该平台的命令直接返回 `RISK_CONTROL`（`detail.cooldown: true`、`detail.until`、`detail.verify_url`），**不发请求、不重试**。
- **解除**：人在浏览器里完成验证后运行 `catbus-agent guard clear <platform>`。MCP 只能查看、不能解除，免得 Agent 自己把冷却清掉继续打。
- **限速**：同一平台相邻两次调用至少间隔：小红书 3 秒，抖音、TikTok、快手、闲鱼、淘宝、京东 2 秒，微博、X 1.5 秒，12306 0.5 秒，其他 1 秒。跨进程生效（状态在文件里），人手动敲命令基本感觉不到。
- `auth` 命令和 `--dry-run` 不受影响。状态文件 `~/.catbus/cache/agent/guard.json`，删掉等于全部解除。

| 环境变量 | 作用 |
|---|---|
| `CATBUS_GUARD=off` | 关掉冷却和限速 |
| `CATBUS_GUARD_INTERVAL=<毫秒>` | 所有平台的最小间隔 |
| `CATBUS_GUARD_INTERVAL_<平台>=<毫秒>` | 单个平台，例如 `CATBUS_GUARD_INTERVAL_XHS=5000` |
| `CATBUS_GUARD_COOLDOWN=<分钟>` | 冷却基数，覆盖按种类的默认值 |

上游的离线测试在同一进程里连续跑上千条命令，所以 vitest 里默认不限速（`VITEST` 环境变量存在且没有显式设置 `CATBUS_GUARD` 时）；fork 自己的测试显式打开。

## Skills

`npm run gen:skills` 从注册表生成 `.claude/skills/catbus-reference/`（hub-and-spoke）：

- `SKILL.md`：两种调用方式、信封、错误码怎么处理、风控冷却、平台路由表；
- `platforms/<id>.md`：这个平台每条已实现命令的用法、位置参数、选项（类型、枚举值、默认值、说明）、输出类型、对应的 MCP 工具名。

上游手写的 `.claude/skills/catbus/` 讲怎么完成任务、平台有哪些坑；生成的这份只讲参数是什么，两者互补。生成结果进版本控制，`tests/agent/fork.test.ts` 检查它是最新的。

## 启动基准

```bash
npm run bench:startup                          # 每项 15 次
node scripts/agent/bench-startup.mjs --max-p95 400   # 超过 400ms 时退出码 1
```

本机（Linux x64，Node 22）结果：`catbus version` p95 约 160ms，`catbus-agent mcp` 完成 initialize + tools/list 约 160ms，`--tools full`（418 个工具）约 145ms。

## 便携包

```bash
node scripts/agent/build-portable.mjs --target linux-x64 --target darwin-arm64 --target win32-x64 [--node 24.15.0]
```

每个目标得到 `.build/portable/catbus-<版本>-<目标>.tar.gz`（约 210 MB，大头是两个验证码模型包），解开后 `bin/catbus`、`bin/catbus-agent` 直接可用。
目标：`linux-x64`、`linux-arm64`、`linux-x64-musl`、`linux-arm64-musl`、`darwin-arm64`、`darwin-x64`、`win32-x64`、`win32-arm64`。全部可以在一台 Linux 上交叉打包：原生依赖用 `npm install --os/--cpu/--libc` 取各目标的预编译包，Node 取官方发行包并校验 SHASUMS256。
GitHub Actions 里的 `portable` workflow（手动触发）打全部目标并上传为 artifact。

没有做成 enterprise-cli 那样的单文件二进制（pkg / Node SEA）：catbus 依赖原生模块（wreq-js 的 TLS 指纹、@napi-rs/canvas），运行时还动态 import 平台 handler、读 `static/` 的签名 JS 和 onnx 模型，打进单文件要么不支持、要么要先解到临时目录。便携包同样解压即用，而且不改上游的任何打包配置。

## 登录态保险库

catbus 的数据目录（`CATBUS_HOME`，默认 `~/.catbus`）放着登录态、配置和缓存。在临时环境里，这个目录会随环境一起消失。保险库就是一个持久目录：每次运行 catbus 前后，和数据目录做一次同步。

```bash
catbus-agent vault init /mnt/project-files/catbus   # 建目录和标记文件，做第一次同步
catbus-agent vault status
catbus-agent vault sync                             # 手动同步一次（平时不需要）
```

- **启用**：设置 `CATBUS_VAULT=<目录>`，或者保险库目录下有标记文件 `.catbus-vault`（默认位置 `/mnt/project-files/catbus`，也就是 Claude 项目的共享文件夹）。`CATBUS_VAULT=off` 关闭。在 Claude 项目里，`vault init` 一次之后，之后每个线程都会自动用它，不需要再设置环境变量。
- **同步什么**：`config.toml`、`auth/**`（全部平台、端和账号的凭证，以及当前账号指针）、`agent/proxy.json`（账号代理）。`cache/` 不同步：它可以随时删除，而且很大。
- **什么时候同步**：每条 `catbus` 命令运行前拉一次、运行后推一次。MCP 的每次调用都在子进程里运行 catbus，所以 CLI 和 MCP 共用同一份登录态。`version`、`help`、`--dry-run` 不同步。实测保险库放在项目共享文件夹时，每条命令多花的时间在几毫秒以内。
- **冲突**：用三方合并，和上次同步的结果比较。只有一边改了，就把改动带到另一边，登出（删除）也会带过去。两边都改了同一个文件（比如两个线程同时刷新了同一个账号的 cookie）时，凭证取 `updated_at` 较新的那份；其他文件运行前以保险库为准，运行后以本地为准。删除和修改冲突时保留修改。
- **并发**：同一台机器上的多个 catbus 进程用锁文件排队。不同机器之间没有锁（共享文件夹不支持跨机器加锁），靠上面的三方合并兜底。
- **加密**：设置 `CATBUS_VAULT_KEY=<口令>` 时，保险库里的文件用 AES-256-GCM 加密（密钥由口令经 scrypt 派生），本地数据目录里仍是明文、权限 0600。口令不对时解不开的文件会被跳过，也不会被覆盖。保险库里原来就有的明文文件，下次同步时会自动加密。
- **为什么不直接把 `CATBUS_HOME` 指向共享文件夹**：也能用，但 Claude 项目的共享文件夹是网络盘（rclone）：权限设置不生效（文件都是 644），不支持硬链接和符号链接，也不能跨机器加锁。缓存放在上面也慢。另外，共享文件夹里的文件会出现在项目的 Library 里，所以凭证最好加密存放。

在 Claude 项目里，建议在环境设置里加两个环境变量：`CATBUS_VAULT_KEY`（必须，自己生成一个长口令，例如 `openssl rand -base64 32`），以及可选的 `CATBUS_VAULT=/mnt/project-files/catbus`。

## 代理

catbus 本身支持全局代理和按平台的代理（AGENTS 5.5），fork 在它们之间加了一层按账号的代理：

```bash
catbus config set proxy http://127.0.0.1:7890                  # 全局
catbus config set xhs.proxy socks5://127.0.0.1:1080            # 按平台
catbus-agent proxy set xhs work socks5://user:pass@1.2.3.4:1080   # 按账号：xhs 的 work 账号
catbus-agent proxy set xhs home direct                          # 这个账号不走代理
catbus-agent proxy list                                         # 密码打码
catbus-agent proxy unset xhs work
```

优先级：`--proxy` > 账号代理 > `<platform>.proxy` > `proxy`。账号代理存在 `CATBUS_HOME/agent/proxy.json`，随保险库同步。支持 http、https、socks4、socks5、socks5h。

和 catbus 一样，不读 `HTTP(S)_PROXY` 环境变量。代理走的是 HTTP CONNECT 或 SOCKS 隧道，TLS 仍然由 catbus 自己发起，所以 TLS 指纹模拟在代理下照样有效。

## 出口自检

```bash
catbus-agent net check --expect CN               # 按全局代理
catbus-agent net check --platform xhs -a work    # 按这个账号实际会用的代理
```

按上面的规则选出代理，然后报告：

- 出口 IP、国家、地区、运营商（ipinfo.io）。运营商像机房或代理服务商时给出警告：平台更容易把这种 IP 判为异常登录。用 `--expect` 指定国家时，不在这个国家也会警告。
- 对方看到的 TLS 指纹（JA4，来自 tls.peet.ws）。catbus 模拟的是 Chrome，结果不像 Chrome（`tls_intact: false`）说明 TLS 在路上被重新签发了，比如企业网关、开了 MITM 的代理，或者云端沙箱的出口网关。这时签名还原的请求更容易触发风控。

## 云端沙箱与本机运行

在 Claude Code 的云端沙箱里实测（2026-11-29），`net check` 的结果是：出口是美国的机房 IP；TLS 指纹是 `t13d911h2_…`，不是 Chrome。原因是沙箱的出网全部经过出口网关，网关会把 TLS 解开再重签，绕过本地代理设置直连也一样。所以在云端，catbus 的指纹模拟不起作用，IP 也是机房的。登录、读取都能用，但风控会比在本机多。

想用自己的 IP 和真实指纹，**就在自己的电脑上运行 catbus**，不要在云端套隧道：

1. 本机装 Node（版本见 AGENTS 7.1），或者用便携包（自带 Node）。在仓库里运行 `npm ci && npm run build && npm i -g .`。
2. 交给 Agent 用：在本机的 Claude Code / Claude Desktop 里接 MCP（`claude mcp add catbus -- catbus-agent mcp`）。如果在 Claude 的项目里工作，也可以让线程通过 Remote Control 在你的电脑上执行命令。两种方式都是在本机运行，请求从本机发出。
3. 登录态：本机的 `~/.catbus` 本身就是持久的，不需要保险库。如果要和云端共用，把本机的 `CATBUS_VAULT` 指向一个同步盘，或者在两边各自登录。

### 本机开着代理软件的 TUN 模式时

TUN 模式会接管本机的全部流量，catbus 发出的请求也会被送到代理节点，平台看到的就是节点 IP。让 catbus 直连就行：

- **Clash Verge / mihomo**：在规则最前面加进程规则。catbus 的进程是 Node，所以按进程名写：

  ```yaml
  rules:
    - PROCESS-NAME,node,DIRECT          # Windows 上写 node.exe
    # 只想让 catbus 直连、不影响其他 Node 程序时，按路径写（便携包里的 node）：
    # - PROCESS-PATH,/opt/catbus/node/bin/node,DIRECT
    # ……原来的规则
  ```

  进程匹配要打开：mihomo 的 `find-process-mode` 不能是 `off`（`strict` 或 `always` 都行）。
- **Surge for Mac**：同样支持 `PROCESS-NAME,node,DIRECT`。
- **按域名直连**（各家都支持，不依赖进程匹配）：把要用的平台的域名加到 DIRECT，例如 `DOMAIN-SUFFIX,xiaohongshu.com,DIRECT`、`DOMAIN-SUFFIX,douyin.com,DIRECT`、`DOMAIN-SUFFIX,bilibili.com,DIRECT`。国内平台本来就多在代理软件的直连规则里。

改完运行 `catbus-agent net check --expect CN` 检查：IP 是你家宽带的、运营商是电信、联通、移动之类，`tls_intact` 是 true，就对了。如果 catbus 自己配了 `proxy`，`net check` 测的是那个代理，不是本机直连。

## 接缝：对上游文件的改动

只有这些，每处都带 `fork（anything-cli）` 注释，`tests/agent/fork.test.ts` 检查它们还在：

| 文件 | 改动 |
|---|---|
| `src/cli/dispatch.ts` | 2 行 import；`runPlatform` 里加载 handler 前 `await guard.before(...)`；`try` 后加一个 `catch` 调 `guard.after(...)` 再抛出；`resolveNetwork(...)` 外面包一层 `applyAccountProxy(...)`。共 6 行 |
| `src/cli/exec.ts` | 1 行 import；`resolveNetwork(...)` 外面包一层 `applyAccountProxy(...)`（终端界面和 CLI 用同一套代理规则）。共 2 行 |
| `src/cli/main.ts` | `run(...)` 前后各调一次 `vault.hook(...)`，加 1 行 import。共 3 行 |
| `package.json` | `bin` 加 `catbus-agent`；`scripts` 加 `gen:skills`、`bench:startup`。共 3 行 |

fork 自己的文件（上游没有，合并时不会冲突）：

```
src/agent/                 catalog.ts（命令目录）、tools.ts（MCP 工具）、mcp.ts（协议）、runner.ts（子进程）、
                           guard.ts（冷却与限速）、skills.ts（技能生成）、main.ts（catbus-agent 入口）、
                           vault.ts（登录态保险库）、proxy.ts（账号代理）、netcheck.ts（出口自检）
scripts/agent/             bench-startup.mjs、build-portable.mjs
tests/agent/               guard / mcp / fork 的测试
.claude/skills/catbus-reference/   生成的技能
.github/workflows/portable.yml
docs/fork/                 本文
FORK.md
```

fork 没有改 `AGENTS.md`（上游的规范，也是冲突高发区）。fork 的约定都写在本文里。

## 同步上游

第一次：

```bash
git remote add upstream https://github.com/cv-cat/catbus.git
```

每次同步：

```bash
git fetch upstream
git checkout -b sync-upstream-$(date +%Y%m%d)
git merge upstream/master          # 用 merge，不要 rebase：fork 的提交历史保持不变，以后的合并基准清楚
npm ci
npm run build
npm run gen:skills                 # 上游加了命令或改了参数时，生成的技能会变
npx vitest run tests/agent         # 先跑 fork 的测试，再跑全量
npx vitest run
```

### 冲突热点与处理

| 文件 | 可能的冲突 | 怎么解决 |
|---|---|---|
| `src/cli/dispatch.ts`、`src/cli/exec.ts` | 上游改了 `runPlatform` / `prepare` 加载 handler 附近，或改了 `try / finally` | 取上游版本，再把 fork 钩子按原位置补回（import、`applyAccountProxy` 包住 `resolveNetwork`、`guard.before` 在 `command.handler!()` 之前、`catch` 在 `finally` 之前）。`tests/agent/fork.test.ts` 会指出缺了哪一处 |
| `src/cli/main.ts` | 上游改了入口 | 取上游版本，再在 `run(...)` 前后补回 `vault.hook('pull' / 'push', ...)` |
| `package.json` | 上游改了 `bin` 或 `scripts` 末尾 | 两边都保留：`catbus-agent` 的 bin、两个 script 加回去 |
| `package-lock.json` | fork 没改它，正常不会冲突 | 万一冲突：取上游版本，再 `npm install` 重新生成 |
| `.claude/skills/catbus-reference/` | 只有 fork 改它 | 合并后 `npm run gen:skills` 重新生成即可 |

### 上游可能的变化与影响

- **上游加平台或命令**：自动出现在 MCP 和生成的技能里，只需要重新 `gen:skills`。新命令的动作如果不在 `READ_ACTIONS`（`src/tui/model.ts`，上游维护）里，会被当作写操作，`--read-only` 时不开放，偏保守。
- **上游改了信封或退出码**：`src/agent/runner.ts` 按 AGENTS 6.1 的信封解析，需要跟着改。
- **上游自己做了 MCP**（AGENTS 7.6 预留了工具名）：比较两边的实现，优先用上游的，fork 只保留冷却、技能生成这些上游没有的部分。工具名本来就和上游预留的一致。
- **上游加了自己的风控退避**：去掉 dispatch 里的 guard 钩子，避免重复冷却。

## 已知限制

- MCP 只有 stdio 传输。
- 登录只能在终端里完成；MCP 里遇到 `AUTH_REQUIRED` / `AUTH_EXPIRED` 时，Agent 按 hint 请用户去终端登录。
- 便携包没有包含 WebUI 前端（`catbus web`），需要时加 `--with-web`（会先 `npm run build:web`）。
- 便携包的 Windows、macOS 版本是在 Linux 上交叉打的，启动脚本和原生依赖的选择有测试覆盖，但还没有在真机上跑过。
