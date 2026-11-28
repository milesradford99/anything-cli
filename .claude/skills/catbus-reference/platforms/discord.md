# Discord（discord）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/discord.md`。

别名：无。{item} 在这里指「消息」。默认端 `pc`。限速：相邻调用至少间隔 1 秒。

- 只读（14）：`auth status`、`auth list`、`user get`、`msg list`、`msg history`、`msg listen`、`msg get`、`guild list`、`guild get`、`channel list`、`channel get`、`reaction list`、`gateway get`、`gateway listen`
- 写入（25）：`auth use`、`msg send`、`msg read`、`msg revoke`、`msg update`、`msg purge`、`msg typing`、`msg pins`、`msg pin`、`msg unpin`、`account settings`、`device register`、`guild leave`、`channel create`、`channel update`、`channel delete`、`reaction add`、`reaction delete`、`reaction clear`、`friend add`、`friend delete`、`friend accept`、`friend block`、`friend unblock`、`attachment download`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `discord_auth_status`。

```
catbus discord auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `discord_auth_list`。

```
catbus discord auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `discord_auth_use`。

```
catbus discord auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `discord_user_get`。

```
catbus discord user get [user]
```

- `user`（可选，默认 `me`）：用户 ID，默认 me

### msg list

列出私信会话。只读 · 需要登录。输出 `Conversation[]`。MCP 工具 `discord_msg_list`。

```
catbus discord msg list
```

### msg history

列出频道或私信的历史消息。只读 · 需要登录 · 分页。输出 `Message[]`。MCP 工具 `discord_msg_history`。

```
catbus discord msg history <conversation>
```

- `conversation`：频道或私信会话 ID

### msg send

向频道或用户发送消息。写操作 · 需要登录。输出 `Message`。MCP 工具 `discord_msg_send`。

```
catbus discord msg send [text]
```

- `text`（可选）：消息内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--to` | string |  | 收信用户 |
| `--conversation` | string |  | 会话 ID |
| `--file` | string |  | 本地附件，最多 25 MiB |
| `--reply-to` | string |  | 回复消息 ID |

### msg listen

监听新消息。只读 · 需要登录 · 长连接（jsonl）。输出 `Message`。MCP 工具 `discord_msg_listen`。

```
catbus discord msg listen
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |
| `--reconnects` | number |  | 断线后的重连次数，默认 5 |
| `--intents` | number |  | Bot Gateway intents 位掩码 |
| `--conversation` | string |  | 只接收指定频道的消息 |

### msg read

标记会话已读。写操作 · 需要登录。输出 `{id}`。MCP 工具 `discord_msg_read`。

```
catbus discord msg read <conversation>
```

- `conversation`：频道或私信会话 ID

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--message` | string | **必填** | 最后已读消息 ID |

### msg revoke

撤回消息。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `discord_msg_revoke`。

```
catbus discord msg revoke <conversation> <message>
```

- `conversation`：频道或私信会话 ID
- `message`：消息 ID

### msg get

查看单条消息。只读 · 需要登录。输出 `Message`。MCP 工具 `discord_msg_get`。

```
catbus discord msg get <conversation> <message>
```

- `conversation`：频道或私信会话 ID
- `message`：消息 ID

### msg update

编辑消息。写操作 · 需要登录。输出 `Message`。MCP 工具 `discord_msg_update`。

```
catbus discord msg update <conversation> <message> <text>
```

- `conversation`：频道或私信会话 ID
- `message`：消息 ID
- `text`：新消息内容

### msg purge

批量删除消息。**危险操作，需 `-y`** · 需要登录。输出 `{ids}`。MCP 工具 `discord_msg_purge`。

```
catbus discord msg purge <conversation> <messages>
```

- `conversation`：频道或私信会话 ID
- `messages`：逗号分隔的 2 至 100 个消息 ID

### msg typing

发送正在输入状态。写操作 · 需要登录。输出 `{id}`。MCP 工具 `discord_msg_typing`。

```
catbus discord msg typing <conversation>
```

- `conversation`：频道或私信会话 ID

### msg pins

列出置顶消息。写操作 · 需要登录。输出 `Message[]`。MCP 工具 `discord_msg_pins`。

```
catbus discord msg pins <conversation>
```

- `conversation`：频道或私信会话 ID

### msg pin

置顶消息。写操作 · 需要登录。输出 `{id}`。MCP 工具 `discord_msg_pin`。

```
catbus discord msg pin <conversation> <message>
```

- `conversation`：频道或私信会话 ID
- `message`：消息 ID

### msg unpin

取消置顶消息。写操作 · 需要登录。输出 `{id}`。MCP 工具 `discord_msg_unpin`。

```
catbus discord msg unpin <conversation> <message>
```

- `conversation`：频道或私信会话 ID
- `message`：消息 ID

### account settings

读取账号设置。写操作 · 需要登录。输出 `{settings}`。MCP 工具 `discord_account_settings`。

```
catbus discord account settings
```

### device register

注册账号设备 ID。写操作 · 需要登录。输出 `{id client_uuid}`。MCP 工具 `discord_device_register`。

```
catbus discord device register
```

### guild list

列出加入的服务器。只读 · 需要登录 · 分页。输出 `{id name icon}[]`。MCP 工具 `discord_guild_list`。

```
catbus discord guild list
```

### guild get

查看服务器详情。只读 · 需要登录。输出 `{id name icon}`。MCP 工具 `discord_guild_get`。

```
catbus discord guild get <guild>
```

- `guild`：服务器 ID

### guild leave

退出服务器。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `discord_guild_leave`。

```
catbus discord guild leave <guild>
```

- `guild`：服务器 ID

### channel list

列出服务器频道。只读 · 需要登录。输出 `{id guild_id name type topic}[]`。MCP 工具 `discord_channel_list`。

```
catbus discord channel list <guild>
```

- `guild`：服务器 ID

### channel get

查看频道详情。只读 · 需要登录。输出 `{id guild_id name type topic}`。MCP 工具 `discord_channel_get`。

```
catbus discord channel get <channel>
```

- `channel`：频道 ID

### channel create

创建服务器频道。写操作 · 需要登录。输出 `{id guild_id name type topic}`。MCP 工具 `discord_channel_create`。

```
catbus discord channel create <guild> <name>
```

- `guild`：服务器 ID
- `name`：频道名

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--channel-type` | number | `0` | 0 文本，2 语音，4 分组，5 公告，13 舞台 |
| `--channel-topic` | string |  | 频道主题 |
| `--parent` | string |  | 父频道 ID |
| `--channel-position` | number |  | 频道位置 |

### channel update

编辑频道名称或主题。写操作 · 需要登录。输出 `{id guild_id name type topic}`。MCP 工具 `discord_channel_update`。

```
catbus discord channel update <channel>
```

- `channel`：频道 ID

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--name` | string |  | 频道名 |
| `--channel-topic` | string |  | 频道主题 |

### channel delete

删除频道。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `discord_channel_delete`。

```
catbus discord channel delete <channel>
```

- `channel`：频道 ID

### reaction list

列出添加反应的用户。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `discord_reaction_list`。

```
catbus discord reaction list <conversation> <message> <emoji>
```

- `conversation`：频道或私信会话 ID
- `message`：消息 ID
- `emoji`：Unicode Emoji 或自定义 Emoji 名称与 ID

### reaction add

添加 Emoji 反应。写操作 · 需要登录。输出 `{id}`。MCP 工具 `discord_reaction_add`。

```
catbus discord reaction add <conversation> <message> <emoji>
```

- `conversation`：频道或私信会话 ID
- `message`：消息 ID
- `emoji`：Unicode Emoji 或自定义 Emoji 名称与 ID

### reaction delete

移除 Emoji 反应。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `discord_reaction_delete`。

```
catbus discord reaction delete <conversation> <message> <emoji>
```

- `conversation`：频道或私信会话 ID
- `message`：消息 ID
- `emoji`：Unicode Emoji 或自定义 Emoji 名称与 ID

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--user-id` | string |  | 移除指定用户的反应，需要管理权限 |

### reaction clear

清空指定 Emoji 或全部反应。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `discord_reaction_clear`。

```
catbus discord reaction clear <conversation> <message> [emoji]
```

- `conversation`：频道或私信会话 ID
- `message`：消息 ID
- `emoji`（可选）：Unicode Emoji 或自定义 Emoji 名称与 ID

### friend add

按 ID 或用户名添加好友。写操作 · 需要登录。输出 `{id target}`。MCP 工具 `discord_friend_add`。

```
catbus discord friend add <target>
```

- `target`：用户 ID、用户名或旧式 name#0001

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--captcha` | boolean |  | 在非交互式调用中启用浏览器人机验证 |

### friend delete

移除好友或取消请求。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `discord_friend_delete`。

```
catbus discord friend delete <user>
```

- `user`：用户 ID

### friend accept

接受好友请求。写操作 · 需要登录。输出 `{id}`。MCP 工具 `discord_friend_accept`。

```
catbus discord friend accept <user>
```

- `user`：用户 ID

### friend block

屏蔽用户。写操作 · 需要登录。输出 `{id}`。MCP 工具 `discord_friend_block`。

```
catbus discord friend block <user>
```

- `user`：用户 ID

### friend unblock

取消屏蔽用户。写操作 · 需要登录。输出 `{id}`。MCP 工具 `discord_friend_unblock`。

```
catbus discord friend unblock <user>
```

- `user`：用户 ID

### attachment download

下载附件到本地。写操作 · 需要登录。输出 `{path filename size}`。MCP 工具 `discord_attachment_download`。

```
catbus discord attachment download <url>
```

- `url`：附件 HTTPS URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--dir` | string |  | 下载目录，默认当前目录 |
| `--overwrite` | boolean |  | 覆盖已有文件，默认跳过 |
| `--subdir` | `none` \| `id` \| `title` |  | 每条内容放进自己的子目录：none（默认）、id、title（按标题） |
| `--meta` | boolean |  | 同时把帖子信息写成 <platform>_<id>.json |
| `--comments` | string |  | 同时导出一级评论：条数或 all，默认不取（隐含 --meta） |
| `--replies` | string |  | 每条一级评论再取多少条回复：条数或 all，默认不取 |
| `--no-media` | boolean |  | 不下载媒体，只写帖子信息（隐含 --meta） |

### gateway get

获取 Gateway 地址。只读 · 需要登录。输出 `{url}`。MCP 工具 `discord_gateway_get`。

```
catbus discord gateway get
```

### gateway listen

接收 Gateway 实时事件。只读 · 需要登录 · 长连接（jsonl）。输出 `{event data}`。MCP 工具 `discord_gateway_listen`。

```
catbus discord gateway listen
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |
| `--reconnects` | number |  | 断线后的重连次数，默认 5 |
| `--intents` | number |  | Bot Gateway intents 位掩码 |
| `--events` | string |  | 逗号分隔的事件名 |
