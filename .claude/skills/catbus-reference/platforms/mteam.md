# M-Team（mteam）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/mteam.md`。

别名：`mt`、`m-team`、`mantou`。{item} 在这里指「种子资源」。默认端 `web`。限速：相邻调用至少间隔 1 秒。

- 只读（15）：`auth status`、`auth list`、`user get`、`user collects`、`item get`、`item search`、`item categories`、`feed list`、`msg list`、`msg history`、`seed list`、`seed stats`、`exam get`、`bonus get`、`bonus history`
- 写入（4）：`auth use`、`item download`、`item collect`、`item uncollect`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `mteam_auth_status`。

```
catbus mteam auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `mteam_auth_list`。

```
catbus mteam auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `mteam_auth_use`。

```
catbus mteam auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `mteam_user_get`。

```
catbus mteam user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

> 只支持 me；PT 上传量、下载量等账号字段可用 --raw 查看

### user collects

用户收藏的种子资源。只读 · 需要登录 · 分页。输出 `Torrent[]`。MCP 工具 `mteam_user_collects`。

```
catbus mteam user collects [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--mode` | `normal` \| `movie` \| `tvshow` \| `music` \| `anime` \| `adult` | `normal` | 分区，默认综合区 |

> 只支持 me；按分区列出（--mode）

### item get

种子资源详情。只读 · 需要登录。输出 `Torrent`。MCP 工具 `mteam_item_get`。

```
catbus mteam item get <item>
```

- `item`：种子资源：ID 或 URL

### item search

搜索种子资源。只读 · 需要登录 · 分页。输出 `Torrent[]`。MCP 工具 `mteam_item_search`。

```
catbus mteam item search <keyword>
```

- `keyword`：关键词

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--mode` | `normal` \| `movie` \| `tvshow` \| `music` \| `anime` \| `adult` | `normal` | 分区，默认综合区 |
| `--category` | string |  | 分类 ID，来自 item categories，多个用逗号分隔 |
| `--free` | boolean |  | 只看免费资源 |
| `--order-by` | `date` \| `size` \| `seeders` \| `leechers` \| `name` |  | 排序字段：date 发布时间、size 大小、seeders 做种数、leechers 下载数、name 名称；默认按站点置顶与发布时间 |
| `--asc` | boolean |  | 配合 --order-by 升序排列，默认降序 |

### item download

下载种子文件（.torrent），可选推送到 qBittorrent。写操作 · 需要登录。输出 `File[]`。MCP 工具 `mteam_item_download`。

```
catbus mteam item download <item>
```

- `item`：种子资源：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--dir` | string |  | 下载目录，默认当前目录 |
| `--overwrite` | boolean |  | 覆盖已有文件，默认跳过 |
| `--subdir` | `none` \| `id` \| `title` |  | 每条内容放进自己的子目录：none（默认）、id、title（按标题） |
| `--meta` | boolean |  | 同时把帖子信息写成 <platform>_<id>.json |
| `--comments` | string |  | 同时导出一级评论：条数或 all，默认不取（隐含 --meta） |
| `--replies` | string |  | 每条一级评论再取多少条回复：条数或 all，默认不取 |
| `--no-media` | boolean |  | 不下载媒体，只写帖子信息（隐含 --meta） |
| `--qbit` | boolean |  | 下载后推送到 qBittorrent |
| `--qbit-category` | string |  | qBittorrent 分类，默认 mteam |
| `--qbit-paused` | boolean |  | 推送后先暂停 |
| `--qbit-savepath` | string |  | qBittorrent 保存目录（qBittorrent 所在机器上的绝对路径），默认用 qBittorrent 的设置 |

> 种子文件含个人 passkey，权限 0600，临时下载链接不输出；--qbit 推送到本机 qBittorrent Web UI（CATBUS_MTEAM_QBIT_URL，默认 http://127.0.0.1:25254），--qbit-savepath 指定保存目录；带 --qbit 时输出 {id files qbit}，qbit.status 为 added / exists，推送失败报错，error.detail.files 是已保存的文件

### item collect

收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `mteam_item_collect`。

```
catbus mteam item collect <item>
```

- `item`：种子资源：ID 或 URL

### item uncollect

取消收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `mteam_item_uncollect`。

```
catbus mteam item uncollect <item>
```

- `item`：种子资源：ID 或 URL

### item categories

种子资源分类，即 --category 的取值。只读 · 需要登录。输出 `Category[]`。MCP 工具 `mteam_item_categories`。

```
catbus mteam item categories
```

### feed list

浏览最新种子资源。只读 · 需要登录 · 分页。输出 `Torrent[]`。MCP 工具 `mteam_feed_list`。

```
catbus mteam feed list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--mode` | `normal` \| `movie` \| `tvshow` \| `music` \| `anime` \| `adult` | `normal` | 分区，默认综合区 |
| `--category` | string |  | 分类 ID，来自 item categories，多个用逗号分隔 |
| `--free` | boolean |  | 只看免费资源 |
| `--order-by` | `date` \| `size` \| `seeders` \| `leechers` \| `name` |  | 排序字段：date 发布时间、size 大小、seeders 做种数、leechers 下载数、name 名称；默认按站点置顶与发布时间 |
| `--asc` | boolean |  | 配合 --order-by 升序排列，默认降序 |

### msg list

站内信列表（每条站内信一项）。只读 · 需要登录 · 分页。输出 `Conversation[]`。MCP 工具 `mteam_msg_list`。

```
catbus mteam msg list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--box` | `inbox` \| `system` \| `sent` | `inbox` | 信箱：inbox 收件箱（默认）、system 系统通知、sent 发件箱 |

> 只读，需要账密登录；--box 选收件箱 / 系统通知 / 发件箱

### msg history

读取一条站内信。只读 · 需要登录 · 分页。输出 `Message[]`。MCP 工具 `mteam_msg_history`。

```
catbus mteam msg history <conversation>
```

- `conversation`：会话 ID

> <conversation> 为 msg list 输出的 id；不会标记为已读

### seed list

我的做种 / 下载中 / 已完成 / 未完成 / 已发布列表。只读 · 需要登录 · 分页。输出 `Torrent[]`。MCP 工具 `mteam_seed_list`。

```
catbus mteam seed list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--status` | `seeding` \| `leeching` \| `completed` \| `incomplete` \| `uploaded` | `seeding` | 列表类型，默认 seeding |

### seed stats

tracker 上当前的做种数和下载数。只读 · 需要登录。输出 `{seeding leeching}`。MCP 工具 `mteam_seed_stats`。

```
catbus mteam seed stats
```

### exam get

进行中的考核（新人考核等）的进度。只读 · 需要登录。输出 `{id title status start_at end_at note items[{name current target done}]}[]`。MCP 工具 `mteam_exam_get`。

```
catbus mteam exam get
```

> items 依次为 download / upload（字节）和 bonus（魔力值），各带 current、target、done；没有进行中的考核时返回空数组

### bonus get

时魔：每小时魔力值、A 值、计入时魔的做种数和体积。只读 · 需要登录。输出 `{per_hour a seeding_count seeding_size_gb two_factor}`。MCP 工具 `mteam_bonus_get`。

```
catbus mteam bonus get
```

### bonus history

魔力值、上传量、下载量的变动记录。只读 · 需要登录 · 分页。输出 `BonusRecord[]`。MCP 工具 `mteam_bonus_history`。

```
catbus mteam bonus history
```

> note 已去掉 IP 和站点内部标记，促销、考核标签转成中文；url 为相关种子的详情页
