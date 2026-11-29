# 远程任务：云端提交，本机执行

在 Claude Code 云端沙箱里直接请求国内平台，很容易触发风控：出口 IP 在美国机房，TLS 也会被出口网关重签，catbus 伪装的浏览器指纹在那里不起作用。远程任务的做法是**云端只提交命令**，由**你自己电脑上的执行端**用本机的网络和登录态执行，再把结果交回云端。

catbus **不自己实现中转**。签名、总线（目前是私有 GitHub 仓库）、worker 都在一个独立的中转项目 relay 里（名字待定；草稿目前在项目共享目录的 `relay-draft/`）。catbus 这边只有两个很薄的接入点：

| 接入点 | 位置 | 做什么 |
|---|---|---|
| 提交方 | `catbus <命令> --remote [<总线>]`（`src/agent/remote/client.ts`） | 先按内置规则检查命令，再运行 `relay submit --kind catbus --input - --wait`，stdin 传 `{"argv": [...]}`；把 relay 交回的输出（执行端 catbus 的原样信封）写到 stdout，退出码也一样 |
| 执行端 | `catbus-agent remote-exec`（`src/agent/remote/exec.ts`） | relay worker 的一个执行器：从 stdin 读 `{"argv": [...]}`，按本机策略检查后执行 catbus，把信封写到 stdout |

两边之间只有 relay 的命令行契约：`submit` 的参数和它输出的 JSON 信封，见 relay 的 README。换中转实现时，catbus 不用改。

## 配置

relay 自己的配置（私有仓库、token、`RELAY_KEY`、`RELAY_BUS`、worker 的 `worker.json`）见 relay 的 README。catbus 这边需要：

**云端**：安装 relay，再用 `CATBUS_RELAY` 指定它的命令。命令按空白切开；路径里有空格时写成 JSON 数组。不设置时用 `relay`：

```bash
CATBUS_RELAY="node /path/to/relay/src/cli.ts"
```

**本机**：在 relay 的 `worker.json` 里配一个名为 `catbus` 的执行器：

```json
{ "executors": { "catbus": { "command": ["catbus-agent", "remote-exec"], "timeout_s": 300 } } }
```

再按需写本机策略 `~/.catbus/agent/remote.json`：

```json
{ "allow": ["xhs", "douyin", "bilibili item *"], "accounts": ["default"], "raw": false, "max_limit": 200 }
```

| 键 | 含义 | 不写时 |
|---|---|---|
| `allow` | 允许远程执行的命令：`<平台>`、`<平台> <resource>`、`<平台> <resource> <action>`，可以用 `*`，平台可以写别名 | 全部读取类命令 |
| `accounts` | `-a` 只能用这些账号 | 不限 |
| `raw` | 是否允许 `--raw`（原始对象里常有带签名的链接） | `false` |
| `max_limit` | `--limit` 的上限 | 200 |

无论策略文件怎么写，下面这些**内置规则都不能放宽**，提交方和执行端都会检查：只能执行读取类命令（写操作、危险操作、登录登出、下载、长连接一律不行）；不能带 `--proxy`、`-y`、`-o`、`-v`、`--all`；只能用平台的默认端。

`catbus-agent remote policy` 列出本机允许远程执行的命令；`catbus-agent remote check xhs item search 猫` 检查某一条命令能不能远程执行。

## 使用

```bash
catbus xhs item search 猫 --limit 20 --remote                  # 总线用 relay 的默认值（RELAY_BUS）
catbus bilibili item get BV1xx411c7mD --remote gh:你/bus#mac   # 指定总线，原样传给 relay --bus
catbus xhs item search 猫 --remote --remote-timeout 600        # 最多等 600 秒（默认 300）
catbus xhs item search 猫 --remote --remote-async              # 立即返回任务号，之后用 relay get 取结果
```

| 情况 | catbus 的信封 |
|---|---|
| 执行完了（不论成败） | 执行端 catbus 原样输出的信封，退出码也一样（风控仍然是 5，未登录仍然是 3，等等） |
| 被执行端拒绝 | `UNSUPPORTED`，`message` 里写明原因 |
| 等待超时 | `NETWORK`，`hint` 为 `relay get <任务>`；任务不会因此取消 |
| GitHub 鉴权失败 | `AUTH_REQUIRED` |
| 找不到 relay | `ERROR`，`hint` 提示设置 `CATBUS_RELAY` |

`catbus-agent mcp` 的工具目前还不会走远程。云端的 Agent 要远程执行时，在 Bash 里运行带 `--remote` 的 catbus 命令。

## 文件

```
src/agent/remote/policy.ts   内置规则与本机策略
src/agent/remote/client.ts   --remote：检查命令、调用 relay、还原信封
src/agent/remote/exec.ts     catbus-agent remote-exec
tests/agent/remote.test.ts   用假的 relay 命令做的离线测试
```

对上游文件的改动只有 `src/cli/main.ts` 里的 3 行：`--` 之前出现 `--remote` 时，把命令交给 `runRemote`。
