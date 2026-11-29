# 远程任务：云端提交，本机执行

在 Claude Code 云端沙箱里直接调用国内平台的接口，很容易触发风控：出口 IP 在美国机房，TLS 也会被出口网关重签，catbus 伪装的浏览器指纹在那里不起作用。远程任务的做法是让**云端只负责提交命令**，命令由**你自己电脑上的 worker** 用本机的网络和登录态执行，执行完再把结果交回云端。

中介是你的一个**私有 GitHub 仓库**：

```
云端 Agent                       私有仓库 anything-cli-bus                   你的电脑
catbus xhs item search 猫 ──→   issue #12  [catbus:submitted]
  --remote                         ```catbus-task  （带签名）```       ←── catbus-agent worker 轮询
                                   [catbus:working]                          校验 → 执行 catbus xhs item search 猫
  等结果 ←────────────────────   评论 ```catbus-result（带签名）```    ←── 交回信封
                                   [catbus:completed]，issue 关闭
```

- 云端不需要放行新的网络，也不需要公网入口，只要能访问 api.github.com。不会搭隧道，也不绕过出口网关。
- 在仓库的 Issues 页面上能看到每一次调用：谁提交的、执行了什么、结果是什么。这些就是审计记录。
- 任务与状态的格式对齐 A2A 的 Task 模型（`submitted / working / completed / failed / rejected`，结果放在 artifacts 里）。以后换成别的中介时不用改格式。

## 一次性配置

### 1. GitHub：建私有仓库

新建一个**私有**仓库，例如 `anything-cli-bus`，勾上 “Add a README”。仓库里不放代码，只当任务总线用。

> 不要用公开仓库，也不要用 anything-cli 本身，它是公开的。任务的参数和结果都会写在 issue 里。worker 遇到公开仓库会拒绝启动。

建议在仓库的 Settings 里关掉 Wiki、Projects 和 Discussions，也不要添加其他协作者。

### 2. GitHub：建 token

在 **Settings → Developer settings → Personal access tokens → Fine-grained tokens** 里新建 token：

| 项 | 取值 |
|---|---|
| Repository access | **Only select repositories**，只选 `anything-cli-bus` |
| Permissions → Issues | **Read and write**（提交任务、交回结果、改标签） |
| Permissions → Contents | **Read and write**（结果超过约 60 KB 时，worker 把它写进仓库的 `results/` 目录） |
| Permissions → Metadata | Read-only（自动勾上） |
| Expiration | 90 天或更短，到期前换新 |

建议云端和本机各用一个 token，泄露一个只需要吊销那一个。本机也可以不建 token，直接用 `gh auth login` 之后的登录态，worker 会自动读取 `gh auth token`。

### 3. 生成签名密钥

在本机执行：

```bash
catbus-agent remote keygen        # 输出 {"data":{"key":"..."}}
```

两端都要设置同一个 `CATBUS_REMOTE_KEY`。worker 只执行用这个密钥签过名的任务，云端也只认用它签过名的结果。所以即使 token 泄露了，没有密钥也下发不了任务，也伪造不了结果。密钥不要提交进任何仓库。

### 4. 云端：设置环境变量

在 Claude Code 云端环境的设置里（Environment → Environment variables）加上：

```bash
CATBUS_REMOTE=gh:<你的 GitHub 用户名>/anything-cli-bus#mac   # 总线；#mac 表示交给名为 mac 的 worker，可以省略
CATBUS_REMOTE_TOKEN=github_pat_...                          # 第 2 步给云端的 token
CATBUS_REMOTE_KEY=...                                       # 第 3 步的密钥
```

云端环境的网络策略只需要放行 `api.github.com`，默认就是放行的。

### 5. 本机：装好 catbus 并登录平台

```bash
git clone https://github.com/<你>/anything-cli && cd anything-cli
npm ci && npm run build && npm i -g .        # 或者用便携包，见 README.md
catbus xhs auth login                        # 需要哪些平台就登录哪些，登录态只保存在本机
```

### 6. 本机：写策略文件（可选，建议写）

`~/.catbus/agent/remote.json`：

```json
{
  "allow": ["xhs", "douyin", "bilibili item *"],
  "accounts": ["default"],
  "authors": ["<你的 GitHub 用户名>"],
  "raw": false,
  "max_limit": 200
}
```

| 键 | 含义 | 不写时 |
|---|---|---|
| `allow` | 允许远程执行的命令：`<平台>`、`<平台> <resource>`、`<平台> <resource> <action>`，可以用 `*`，平台可以写别名 | 全部读取类命令 |
| `accounts` | 任务里的 `-a` 只能用这些账号 | 不限 |
| `authors` | 只认这些 GitHub 用户开的 issue | 总线仓库的 owner |
| `raw` | 是否允许 `--raw`（原始对象里常有带签名的链接） | `false` |
| `max_limit` | `--limit` 的上限 | 200 |

无论策略文件怎么写，下面这些**内置规则都不能放宽**：只能执行读取类命令（写操作、危险操作、登录登出、下载、长连接一律不行）；不能带 `--proxy`、`-y`、`-o`、`-v`、`--all`；只能用平台的默认端。

用 `catbus-agent remote policy` 查看当前生效的允许列表，用 `catbus-agent remote check xhs item search 猫` 检查某一条命令能不能远程执行。

### 7. 本机：初始化并启动 worker

```bash
export CATBUS_REMOTE=gh:<你>/anything-cli-bus
export CATBUS_REMOTE_KEY=...
export CATBUS_REMOTE_TOKEN=github_pat_...      # 用 gh auth login 的话可以不设

catbus-agent remote init --target mac          # 检查仓库是私有的，并建好 catbus:* 标签
catbus-agent worker --target mac               # 每 15 秒检查一次，Ctrl-C 停止
```

| 选项 | 说明 | 默认 |
|---|---|---|
| `--bus gh:<owner>/<repo>` | 总线 | `CATBUS_REMOTE` |
| `--target <名字>` | 这个 worker 的名字。只处理交给它的任务和没有指定 target 的任务。有几台电脑就起几个不同的名字 | 不限 |
| `--interval <秒>` | 轮询间隔，至少 5 秒。没有新任务时 GitHub 返回 304，不占 API 额度 | 15 |
| `--timeout <秒>` | 单个任务的超时 | 300 |
| `--once` | 只处理一轮就退出（适合用 cron 或 launchd 定时跑） | — |

想让 worker 常驻，macOS 可以用 launchd，新建 `~/Library/LaunchAgents/dev.catbus.worker.plist`：

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>dev.catbus.worker</string>
  <key>ProgramArguments</key><array>
    <string>/usr/local/bin/catbus-agent</string><string>worker</string><string>--target</string><string>mac</string>
  </array>
  <key>EnvironmentVariables</key><dict>
    <key>CATBUS_REMOTE</key><string>gh:你/anything-cli-bus</string>
    <key>CATBUS_REMOTE_KEY</key><string>...</string>
    <key>CATBUS_REMOTE_TOKEN</key><string>github_pat_...</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>/tmp/catbus-worker.log</string>
</dict></plist>
```

```bash
chmod 600 ~/Library/LaunchAgents/dev.catbus.worker.plist   # 里面有密钥
launchctl load ~/Library/LaunchAgents/dev.catbus.worker.plist
```

Linux 用 systemd 的用户服务：`ExecStart=catbus-agent worker --target linux`，`EnvironmentFile=~/.config/catbus-worker.env`（权限 600），并且 `Restart=always`。

如果本机开着 Clash 或 mihomo 的 TUN 模式，记得加一条 `PROCESS-NAME,node,DIRECT` 规则，让 catbus 用真实 IP 出去。

## 使用

在云端（或者任何设置了上面三个环境变量的地方）：

```bash
catbus xhs item search 猫 --limit 20 --remote                  # 等待结果；stdout 和在本机执行时一样
catbus bilibili item get BV1xx411c7mD --remote gh:你/anything-cli-bus#mac
catbus xhs item search 猫 --remote --remote-timeout 600        # 最多等 600 秒（默认 300）
catbus xhs item search 猫 --remote --remote-async              # 立即返回任务号
catbus-agent remote get gh:你/anything-cli-bus#12              # 取结果；还没完成时返回状态
```

- 成功时，stdout 就是本机那边 catbus 原样输出的信封，退出码也一样（风控仍然是 5，未登录仍然是 3，等等）。
- 被本机拒绝时报 `UNSUPPORTED`，`message` 里写明原因，例如不在允许列表里、签名不对或任务已过期。
- 等到超时报 `NETWORK`，`hint` 给出 `catbus-agent remote get <任务>`。任务不会因此取消，worker 之后执行完仍然会交回结果。
- 任务默认 10 分钟后过期；`--remote-timeout` 更长时，有效期跟着延长，最长 24 小时。过期的任务 worker 不会执行。

`catbus-agent mcp` 的工具还不会走远程：云端的 Agent 要远程执行时，在 Bash 里运行带 `--remote` 的 catbus 命令。

## 安全模型

| 威胁 | 防护 |
|---|---|
| 有人往总线里塞任务 | 仓库是私有的；worker 只认 `authors` 里的人开的 issue，其他的一概不碰；任务还必须带有效的签名 |
| GitHub token 泄露 | 没有 `CATBUS_REMOTE_KEY` 签不出有效的任务，也伪造不了结果。泄露后吊销这个 token 即可 |
| 重放旧任务 | 每个任务都有 ID 和过期时间；worker 会记下执行过的 ID（`~/.catbus/agent/remote-seen.json`），保留到任务过期 |
| 通过任务执行危险操作 | 只能执行读取类命令，参数只交给 catbus 自己的参数解析器，不经过 shell；本机策略可以进一步收窄 |
| 结果被篡改或伪造 | 结果也带签名，云端只认签名正确的结果；大结果的 sha256 也在签名里 |
| 凭证外泄 | 登录态和 cookie 只保存在本机，从不离开本机；默认不允许 `--raw`；不能远程执行 `auth login`、`auth logout`，也不能下载 |
| 有人往 worker 里注入 prompt | worker 是确定性程序，不是 LLM，只读 issue 里带签名的 JSON 代码块，不读自然语言 |

审计记录在两处：仓库的 Issues（谁提交的、哪个 worker、退出码、结果全文），以及本机的 `~/.catbus/agent/remote.log`（每行一条，jsonl 格式）。

## 已知限制

- 延迟取决于轮询间隔：worker 默认 15 秒检查一次，云端从 2 秒开始逐步放宽到 10 秒，所以一次调用通常要多等 5 到 30 秒。
- 同一个 target 不要起两个 worker：认领任务没有加锁，两个 worker 可能会执行同一个任务。
- worker 在执行中途退出时，下次用同一个 `--target` 启动，会把这些任务标成失败。没有 target 的 worker 不做这一步。
- GitHub 对“创建内容”有二级限流（大约每分钟几十条），不适合高频批量调用。批量的活建议在本机直接跑。
- 长连接（`live listen` 等）不能远程执行。

## 文件

```
src/agent/remote/task.ts     任务和结果的格式、签名、校验
src/agent/remote/policy.ts   内置规则与本机策略
src/agent/remote/github.ts   GitHub REST 最小客户端（node:https，按需走 HTTPS_PROXY 的 CONNECT 隧道，带 ETag 缓存）
src/agent/remote/bus.ts      提交、等结果、worker
src/agent/remote/client.ts   catbus --remote / catbus-agent remote run|get
src/agent/remote/cli.ts      catbus-agent remote … / worker 的命令行
tests/agent/remote.test.ts   用内存里的假 GitHub 做的离线测试
```

对上游文件的改动只有 `src/cli/main.ts` 里的 3 行：`--` 之前出现 `--remote` 时，把命令交给 `runRemote`。
