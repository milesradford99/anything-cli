# TikTok（tiktok）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/tiktok.md`。

别名：`tt`。{item} 在这里指「视频」。默认端 `web`。限速：相邻调用至少间隔 2 秒。

- 只读（36）：`auth status`、`auth list`、`user get`、`user items`、`user collects`、`user reposts`、`user followers`、`user following`、`item get`、`item search`、`item related`、`item list`、`item media`、`product get`、`comment list`、`comment replies`、`feed list`、`live get`、`live list`、`live search`、`live categories`、`live listen`、`live history`、`live rank`、`live gifts`、`live media`、`keyword suggest`、`notice list`、`notice count`、`msg list`、`msg history`、`msg listen`、`folder list`、`folder items`、`series list`、`poi search`
- 写入（17）：`auth use`、`user follow`、`user unfollow`、`item download`、`item like`、`item unlike`、`item collect`、`item uncollect`、`item publish`、`comment add`、`live send`、`live like`、`msg send`、`media upload`、`folder create`、`folder update`、`folder add`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `tiktok_auth_status`。

```
catbus tiktok auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `tiktok_auth_list`。

```
catbus tiktok auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `tiktok_auth_use`。

```
catbus tiktok auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `tiktok_user_get`。

```
catbus tiktok user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

> me 部分支持

### user items

用户发布的视频。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `tiktok_user_items`。

```
catbus tiktok user items <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user collects

用户收藏的视频。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `tiktok_user_collects`。

```
catbus tiktok user collects [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### user reposts

用户转发的视频。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `tiktok_user_reposts`。

```
catbus tiktok user reposts [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### user followers

粉丝列表。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `tiktok_user_followers`。

```
catbus tiktok user followers [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### user following

关注列表。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `tiktok_user_following`。

```
catbus tiktok user following [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### user follow

关注。写操作 · 需要登录。输出 `{id}`。MCP 工具 `tiktok_user_follow`。

```
catbus tiktok user follow <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user unfollow

取消关注。写操作 · 需要登录。输出 `{id}`。MCP 工具 `tiktok_user_unfollow`。

```
catbus tiktok user unfollow <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### item get

视频详情。只读 · 需要登录。输出 `Item`。MCP 工具 `tiktok_item_get`。

```
catbus tiktok item get <item>
```

- `item`：视频：ID 或 URL

### item search

搜索视频。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `tiktok_item_search`。

```
catbus tiktok item search <keyword>
```

- `keyword`：关键词

### item related

相关推荐。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `tiktok_item_related`。

```
catbus tiktok item related <item>
```

- `item`：视频：ID 或 URL

### item list

我发布的视频，带审核状态。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `tiktok_item_list`。

```
catbus tiktok item list
```

### item media

视频的媒体地址。只读 · 需要登录。输出 `Media[]`。MCP 工具 `tiktok_item_media`。

```
catbus tiktok item media <item>
```

- `item`：视频：ID 或 URL

> 媒体地址取自视频详情（video.playAddr，图文取 imagePost），上游没有单独的解析接口

### item download

下载视频的媒体和信息。写操作 · 需要登录。输出 `File[]`。MCP 工具 `tiktok_item_download`。

```
catbus tiktok item download <item>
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

> 媒体地址同 item media

### item like

点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `tiktok_item_like`。

```
catbus tiktok item like <item>
```

- `item`：视频：ID 或 URL

### item unlike

取消点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `tiktok_item_unlike`。

```
catbus tiktok item unlike <item>
```

- `item`：视频：ID 或 URL

### item collect

收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `tiktok_item_collect`。

```
catbus tiktok item collect <item>
```

- `item`：视频：ID 或 URL

### item uncollect

取消收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `tiktok_item_uncollect`。

```
catbus tiktok item uncollect <item>
```

- `item`：视频：ID 或 URL

### item publish

发布视频。写操作 · 需要登录。输出 `Item`。MCP 工具 `tiktok_item_publish`。

```
catbus tiktok item publish
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--text` | string |  | 正文，@file 表示从文件读取 |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--video` | string |  | 视频（路径或 URL） |
| `--cover` | string |  | 封面（路径或 URL） |
| `--tag` | string（可重复） |  | 标签 |
| `--topic` | string（可重复） |  | 话题 |
| `--mention` | string（可重复） |  | @ 的用户 |
| `--visibility` | `public` \| `private` \| `friends` | `public` | 可见范围 |
| `--allow-comment` | `on` \| `off` |  | 允许评论，默认 on |
| `--allow-duet` | `on` \| `off` |  | 允许合拍（Duet），默认 视频 off、图文 on |
| `--allow-stitch` | `on` \| `off` |  | 允许拼接（Stitch），默认 视频 off、图文 on |
| `--allow-content-reuse` | `on` \| `off` |  | 允许他人复用内容，默认 on |
| `--allow-ai-remix` | `on` \| `off` |  | 允许AI 改编，默认 on |

### product get

商品详情。只读 · 需要登录。输出 `Item`。MCP 工具 `tiktok_product_get`。

```
catbus tiktok product get <product>
```

- `product`：商品：ID 或 URL

### comment list

评论列表，也用于商品评价。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `tiktok_comment_list`。

```
catbus tiktok comment list <item>
```

- `item`：视频：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--product` | boolean |  | 把参数当作商品，列出商品评价 |

### comment replies

评论的回复。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `tiktok_comment_replies`。

```
catbus tiktok comment replies <item> <comment>
```

- `item`：视频：ID 或 URL
- `comment`：评论 ID

### comment add

发表评论。写操作 · 需要登录。输出 `Comment`。MCP 工具 `tiktok_comment_add`。

```
catbus tiktok comment add <item> <text>
```

- `item`：视频：ID 或 URL
- `text`：评论内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--reply-to` | string |  | 回复某条评论（评论 ID） |

### feed list

推荐 / 热门 / 关注流。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `tiktok_feed_list`。

```
catbus tiktok feed list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--kind` | `recommend` \| `following` | `recommend` | 流的种类 |

### live get

直播间信息。只读 · 需要登录。输出 `Live`。MCP 工具 `tiktok_live_get`。

```
catbus tiktok live get <room>
```

- `room`：直播间：ID 或 URL

### live list

直播列表。只读 · 需要登录 · 分页。输出 `Live[]`。MCP 工具 `tiktok_live_list`。

```
catbus tiktok live list
```

> 只有关注的人里正在直播的（上游 get_webcast_feed 是直播页侧栏的关注列表）；没关注的人在播时为空

### live search

搜索直播。只读 · 需要登录 · 分页。输出 `Live[]`。MCP 工具 `tiktok_live_search`。

```
catbus tiktok live search <keyword>
```

- `keyword`：关键词

### live categories

直播分类。只读 · 需要登录。输出 `Category[]`。MCP 工具 `tiktok_live_categories`。

```
catbus tiktok live categories
```

### live listen

监听弹幕、礼物、进场等事件。只读 · 需要登录 · 长连接（jsonl）。输出 `Event`。MCP 工具 `tiktok_live_listen`。

```
catbus tiktok live listen <room>
```

- `room`：直播间：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

### live history

最近的弹幕。只读 · 需要登录。输出 `Event[]`。MCP 工具 `tiktok_live_history`。

```
catbus tiktok live history <room>
```

- `room`：直播间：ID 或 URL

> 只有进房拉取（im/fetch）时带回的弹幕

### live send

发弹幕，或用 --gift 送礼。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `tiktok_live_send`。

```
catbus tiktok live send <room> [text]
```

- `room`：直播间：ID 或 URL
- `text`（可选）：弹幕内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--gift` | string |  | 礼物 id，取值来自 live gifts |
| `--count` | number |  | 礼物数量 |

> --gift 规划中

### live like

直播间点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `tiktok_live_like`。

```
catbus tiktok live like <room>
```

- `room`：直播间：ID 或 URL

### live rank

直播间排行榜。只读 · 需要登录。输出 `Rank[]`。MCP 工具 `tiktok_live_rank`。

```
catbus tiktok live rank <room>
```

- `room`：直播间：ID 或 URL

### live gifts

礼物列表。只读 · 需要登录。输出 `Gift[]`。MCP 工具 `tiktok_live_gifts`。

```
catbus tiktok live gifts <room>
```

- `room`：直播间：ID 或 URL

### live media

直播流地址。只读 · 需要登录。输出 `Media[]`。MCP 工具 `tiktok_live_media`。

```
catbus tiktok live media <room>
```

- `room`：直播间：ID 或 URL

> 上游没有解析拉流地址：取自 /api-live/user/room 的 liveRoom.streamData，或 room/enter 的 stream_url

### keyword suggest

搜索联想词。只读 · 需要登录。输出 `Keyword[]`。MCP 工具 `tiktok_keyword_suggest`。

```
catbus tiktok keyword suggest <prefix>
```

- `prefix`：输入的前缀

### notice list

通知列表。只读 · 需要登录 · 分页。输出 `Notice[]`。MCP 工具 `tiktok_notice_list`。

```
catbus tiktok notice list
```

### notice count

未读通知数。只读 · 需要登录。输出 `NoticeCount`。MCP 工具 `tiktok_notice_count`。

```
catbus tiktok notice count
```

### msg list

会话列表。只读 · 需要登录 · 分页。输出 `Conversation[]`。MCP 工具 `tiktok_msg_list`。

```
catbus tiktok msg list
```

### msg history

会话的消息记录。只读 · 需要登录 · 分页。输出 `Message[]`。MCP 工具 `tiktok_msg_history`。

```
catbus tiktok msg history <conversation>
```

- `conversation`：会话 ID

### msg send

发私信；--item 表示联系商品的卖家或客服。写操作 · 需要登录。输出 `Message`。MCP 工具 `tiktok_msg_send`。

```
catbus tiktok msg send [text]
```

- `text`（可选）：消息内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--to` | string |  | 收信用户 |
| `--conversation` | string |  | 会话 ID |
| `--item` | string |  | 商品：ID 或 URL |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--video` | string |  | 视频（路径或 URL） |

> 只支持文本，只能发给已有会话的用户（上游不能新建会话）

### msg listen

监听新消息。只读 · 需要登录 · 长连接（jsonl）。输出 `Message`。MCP 工具 `tiktok_msg_listen`。

```
catbus tiktok msg listen
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

### media upload

上传媒体。写操作 · 需要登录。输出 `Media`。MCP 工具 `tiktok_media_upload`。

```
catbus tiktok media upload <file>
```

- `file`：本地文件路径

### folder list

收藏夹列表。只读 · 需要登录 · 分页。输出 `Folder[]`。MCP 工具 `tiktok_folder_list`。

```
catbus tiktok folder list [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### folder items

收藏夹里的视频。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `tiktok_folder_items`。

```
catbus tiktok folder items <folder>
```

- `folder`：收藏夹 ID

### folder create

新建收藏夹。写操作 · 需要登录。输出 `Folder`。MCP 工具 `tiktok_folder_create`。

```
catbus tiktok folder create <name>
```

- `name`：收藏夹名字

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--visibility` | `public` \| `private` |  | 公开或私密；新建默认 private，修改时不给则不变 |

### folder update

修改收藏夹。写操作 · 需要登录。输出 `Folder`。MCP 工具 `tiktok_folder_update`。

```
catbus tiktok folder update <folder>
```

- `folder`：收藏夹 ID

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--name` | string |  | 新名字 |
| `--visibility` | `public` \| `private` |  | 公开或私密；新建默认 private，修改时不给则不变 |

### folder add

把视频加入收藏夹（只能加已收藏的视频）。写操作 · 需要登录。输出 `{id}`。MCP 工具 `tiktok_folder_add`。

```
catbus tiktok folder add <folder> <item>
```

- `folder`：收藏夹 ID
- `item`：视频：ID 或 URL

### series list

合集列表。只读 · 需要登录 · 分页。输出 `Series[]`。MCP 工具 `tiktok_series_list`。

```
catbus tiktok series list [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### poi search

搜索地点。只读 · 需要登录 · 分页。输出 `Poi[]`。MCP 工具 `tiktok_poi_search`。

```
catbus tiktok poi search <keyword>
```

- `keyword`：关键词

> 在推荐地点里按关键词筛选
