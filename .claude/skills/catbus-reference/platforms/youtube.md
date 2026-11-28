# YouTube（youtube）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/youtube.md`。

别名：`yt`。{item} 在这里指「视频」。默认端 `web`。限速：相邻调用至少间隔 1 秒。

- 只读（26）：`auth status`、`auth list`、`user get`、`user search`、`user items`、`user likes`、`user collects`、`user following`、`item get`、`item search`、`item related`、`item list`、`item media`、`comment list`、`comment replies`、`feed list`、`live get`、`live search`、`live listen`、`live history`、`keyword suggest`、`notice list`、`notice count`、`series list`、`series items`、`history list`
- 写入（16）：`auth use`、`user follow`、`user unfollow`、`item download`、`item like`、`item unlike`、`item collect`、`item uncollect`、`item publish`、`item delete`、`comment add`、`comment delete`、`comment like`、`comment unlike`、`live send`、`channel create`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `youtube_auth_status`。

```
catbus youtube auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `youtube_auth_list`。

```
catbus youtube auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `youtube_auth_use`。

```
catbus youtube auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 可免登录。输出 `User`。MCP 工具 `youtube_user_get`。

```
catbus youtube user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

> <user> 为频道 ID（UC…）、@handle 或频道链接

### user search

搜索用户。只读 · 可免登录 · 分页。输出 `User[]`。MCP 工具 `youtube_user_search`。

```
catbus youtube user search <keyword>
```

- `keyword`：关键词

### user items

用户发布的视频。只读 · 可免登录 · 分页。输出 `Item[]`。MCP 工具 `youtube_user_items`。

```
catbus youtube user items <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

> 频道「视频」tab，不含 Shorts 和直播

### user likes

用户点赞的视频。只读 · 可免登录 · 分页。输出 `Item[]`。MCP 工具 `youtube_user_likes`。

```
catbus youtube user likes [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

> 只能看自己的（me），即「已点赞的视频」播放列表

### user collects

用户收藏的视频。只读 · 可免登录 · 分页。输出 `Item[]`。MCP 工具 `youtube_user_collects`。

```
catbus youtube user collects [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

> 只能看自己的（me），即「稍后观看」列表

### user following

关注列表。只读 · 可免登录 · 分页。输出 `User[]`。MCP 工具 `youtube_user_following`。

```
catbus youtube user following [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

> 只能看自己的（me）订阅

### user follow

关注。写操作 · 需要登录。输出 `{id}`。MCP 工具 `youtube_user_follow`。

```
catbus youtube user follow <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

> 订阅频道

### user unfollow

取消关注。写操作 · 需要登录。输出 `{id}`。MCP 工具 `youtube_user_unfollow`。

```
catbus youtube user unfollow <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

> 取消订阅

### item get

视频详情。只读 · 可免登录。输出 `Item`。MCP 工具 `youtube_item_get`。

```
catbus youtube item get <item>
```

- `item`：视频：ID 或 URL

### item search

搜索视频。只读 · 可免登录 · 分页。输出 `Item[]`。MCP 工具 `youtube_item_search`。

```
catbus youtube item search <keyword>
```

- `keyword`：关键词

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--sort` | `general` \| `popular` |  | 排序 |
| `--time` | `all` \| `day` \| `week` \| `month` \| `year` |  | 时间范围 |
| `--type` | `all` \| `video` |  | 类型 |

### item related

相关推荐。只读 · 可免登录 · 分页。输出 `Item[]`。MCP 工具 `youtube_item_related`。

```
catbus youtube item related <item>
```

- `item`：视频：ID 或 URL

### item list

我发布的视频，带审核状态。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `youtube_item_list`。

```
catbus youtube item list
```

> 自己频道上传的视频，数据来自 YouTube Studio

### item media

视频的媒体地址。只读 · 可免登录。输出 `Media[]`。MCP 工具 `youtube_item_media`。

```
catbus youtube item media <item>
```

- `item`：视频：ID 或 URL

> 最清晰的视频轨 + 音频轨（分轨）。走 VISIONOS 客户端、不带登录，同一出口 IP 请求过多会触发人机验证；年龄限制等视频拿不到

### item download

下载视频的媒体和信息。写操作 · 可免登录。输出 `File[]`。MCP 工具 `youtube_item_download`。

```
catbus youtube item download <item>
```

- `item`：视频：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--dir` | string |  | 下载目录，默认当前目录 |
| `--overwrite` | boolean |  | 覆盖已有文件，默认跳过 |
| `--subdir` | `none` \| `id` \| `title` |  | 每条内容放进自己的子目录：none（默认）、id、title（按标题） |
| `--meta` | boolean |  | 同时把帖子信息写成 <platform>_<id>.json |
| `--comments` | string |  | 同时导出一级评论：条数或 all，默认不取（隐含 --meta） |
| `--replies` | string |  | 每条一级评论再取多少条回复：条数或 all，默认不取 |
| `--no-media` | boolean |  | 不下载媒体，只写帖子信息（隐含 --meta） |

> 下载 item media 的视频轨和音频轨两个文件，不合流

### item like

点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `youtube_item_like`。

```
catbus youtube item like <item>
```

- `item`：视频：ID 或 URL

### item unlike

取消点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `youtube_item_unlike`。

```
catbus youtube item unlike <item>
```

- `item`：视频：ID 或 URL

> 取消点赞（也会取消点踩）

### item collect

收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `youtube_item_collect`。

```
catbus youtube item collect <item>
```

- `item`：视频：ID 或 URL

> 加入稍后观看

### item uncollect

取消收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `youtube_item_uncollect`。

```
catbus youtube item uncollect <item>
```

- `item`：视频：ID 或 URL

> 移出稍后观看

### item publish

发布视频。写操作 · 需要登录。输出 `Item`。MCP 工具 `youtube_item_publish`。

```
catbus youtube item publish
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--title` | string |  | 标题 |
| `--text` | string |  | 正文，@file 表示从文件读取 |
| `--video` | string |  | 视频（路径或 URL） |
| `--cover` | string |  | 封面（路径或 URL） |
| `--tag` | string（可重复） |  | 标签 |
| `--visibility` | `public` \| `private` | `public` | 可见范围 |
| `--schedule` | string |  | 定时发布（ISO 时间） |

> 走 YouTube Studio：分段上传，建视频要求 BotGuard 校验，需要本地 Chromium（见 AGENTS 5.7）。账号要先开频道；--schedule 先建成私享，到点转公开。视频上传已真机验证。--cover 要求频道已开通自定义缩略图（手机验证），没开通时上传前报错

### item delete

删除视频。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `youtube_item_delete`。

```
catbus youtube item delete <item>
```

- `item`：视频：ID 或 URL

> 只能删自己的视频；同样需要本地 Chromium（BotGuard 校验）

### comment list

评论列表，也用于商品评价。只读 · 可免登录 · 分页。输出 `Comment[]`。MCP 工具 `youtube_comment_list`。

```
catbus youtube comment list <item>
```

- `item`：视频：ID 或 URL

### comment replies

评论的回复。只读 · 可免登录 · 分页。输出 `Comment[]`。MCP 工具 `youtube_comment_replies`。

```
catbus youtube comment replies <item> <comment>
```

- `item`：视频：ID 或 URL
- `comment`：评论 ID

> <comment> 为根评论 ID；YouTube 的回复只有一层

### comment add

发表评论。写操作 · 需要登录。输出 `Comment`。MCP 工具 `youtube_comment_add`。

```
catbus youtube comment add <item> <text>
```

- `item`：视频：ID 或 URL
- `text`：评论内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--reply-to` | string |  | 回复某条评论（评论 ID） |

> --reply-to 给根评论或某条回复，回复都挂在根评论下

### comment delete

删除评论。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `youtube_comment_delete`。

```
catbus youtube comment delete <item> <comment>
```

- `item`：视频：ID 或 URL
- `comment`：评论 ID

> 只能删自己的评论

### comment like

点赞评论。写操作 · 需要登录。输出 `{id}`。MCP 工具 `youtube_comment_like`。

```
catbus youtube comment like <item> <comment>
```

- `item`：视频：ID 或 URL
- `comment`：评论 ID

### comment unlike

取消点赞评论。写操作 · 需要登录。输出 `{id}`。MCP 工具 `youtube_comment_unlike`。

```
catbus youtube comment unlike <item> <comment>
```

- `item`：视频：ID 或 URL
- `comment`：评论 ID

### feed list

推荐 / 热门 / 关注流。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `youtube_feed_list`。

```
catbus youtube feed list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--kind` | `recommend` \| `following` | `recommend` | 流的种类 |

> 首页推荐与订阅流；游客态首页为空，所以需要登录

### live get

直播间信息。只读 · 可免登录。输出 `Live`。MCP 工具 `youtube_live_get`。

```
catbus youtube live get <room>
```

- `room`：直播间：ID 或 URL

> <room> 为直播的视频 ID 或链接

### live search

搜索直播。只读 · 可免登录 · 分页。输出 `Live[]`。MCP 工具 `youtube_live_search`。

```
catbus youtube live search <keyword>
```

- `keyword`：关键词

### live listen

监听弹幕、礼物、进场等事件。只读 · 可免登录 · 长连接（jsonl）。输出 `Event`。MCP 工具 `youtube_live_listen`。

```
catbus youtube live listen <room>
```

- `room`：直播间：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

> 轮询直播聊天：文字消息、Super Chat、会员

### live history

最近的弹幕。只读 · 可免登录。输出 `Event[]`。MCP 工具 `youtube_live_history`。

```
catbus youtube live history <room>
```

- `room`：直播间：ID 或 URL

### live send

发弹幕，或用 --gift 送礼。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `youtube_live_send`。

```
catbus youtube live send <room> [text]
```

- `room`：直播间：ID 或 URL
- `text`（可选）：弹幕内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--gift` | string |  | 礼物 id，取值来自 live gifts |
| `--count` | number |  | 礼物数量 |

> 只发文字；不支持 --gift

### keyword suggest

搜索联想词。只读 · 可免登录。输出 `Keyword[]`。MCP 工具 `youtube_keyword_suggest`。

```
catbus youtube keyword suggest <prefix>
```

- `prefix`：输入的前缀

### notice list

通知列表。只读 · 需要登录 · 分页。输出 `Notice[]`。MCP 工具 `youtube_notice_list`。

```
catbus youtube notice list
```

### notice count

未读通知数。只读 · 需要登录。输出 `NoticeCount`。MCP 工具 `youtube_notice_count`。

```
catbus youtube notice count
```

> 只有未读总数，不分类

### series list

合集列表。只读 · 可免登录 · 分页。输出 `Series[]`。MCP 工具 `youtube_series_list`。

```
catbus youtube series list [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

> 频道公开的播放列表；me 为自己的全部播放列表（需要登录）

### series items

合集里的视频。只读 · 可免登录 · 分页。输出 `Item[]`。MCP 工具 `youtube_series_items`。

```
catbus youtube series items <series>
```

- `series`：合集 ID

> <series> 为播放列表 ID（PL…）或带 list= 的链接

### history list

浏览历史。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `youtube_history_list`。

```
catbus youtube history list
```

### channel create

给当前账号开 YouTube 频道。写操作 · 需要登录。输出 `User`。MCP 工具 `youtube_channel_create`。

```
catbus youtube channel create
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--name` | string |  | 频道名称，默认用账号名 |
| `--handle` | string |  | 频道 @handle（不带 @），默认用 YouTube 推荐的 |

> 上传视频、发评论、发直播聊天都要求账号有频道；开好后凭证里的用户 ID 换成频道 ID
