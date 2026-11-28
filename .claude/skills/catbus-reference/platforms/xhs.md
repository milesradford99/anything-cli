# 小红书（xhs）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/xhs.md`。

别名：`xiaohongshu`、`rednote`。{item} 在这里指「笔记」。默认端 `web`。限速：相邻调用至少间隔 3 秒。

- 只读（32）：`auth status`、`auth list`、`user get`、`user search`、`user items`、`user likes`、`user collects`、`user following`、`item get`、`item search`、`item list`、`item media`、`comment list`、`comment replies`、`feed list`、`feed categories`、`live get`、`live list`、`live categories`、`live listen`、`live gifts`、`live products`、`keyword suggest`、`keyword hot`、`notice list`、`notice count`、`msg list`、`msg history`、`msg listen`、`folder list`、`topic search`、`poi search`
- 写入（9）：`auth use`、`item download`、`item publish`、`live send`、`msg send`、`msg read`、`msg revoke`、`msg delete`、`media upload`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `xhs_auth_status`。

```
catbus xhs auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `xhs_auth_list`。

```
catbus xhs auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `xhs_auth_use`。

```
catbus xhs auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `xhs_user_get`。

```
catbus xhs user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user search

搜索用户。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `xhs_user_search`。

```
catbus xhs user search <keyword>
```

- `keyword`：关键词

### user items

用户发布的笔记。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `xhs_user_items`。

```
catbus xhs user items <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user likes

用户点赞的笔记。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `xhs_user_likes`。

```
catbus xhs user likes [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### user collects

用户收藏的笔记。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `xhs_user_collects`。

```
catbus xhs user collects [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### user following

关注列表。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `xhs_user_following`。

```
catbus xhs user following [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

> 只支持 me

### item get

笔记详情。只读 · 需要登录。输出 `Item`。MCP 工具 `xhs_item_get`。

```
catbus xhs item get <item>
```

- `item`：笔记：ID 或 URL

### item search

搜索笔记。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `xhs_item_search`。

```
catbus xhs item search <keyword>
```

- `keyword`：关键词

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--sort` | `general` \| `latest` \| `popular` \| `comments` \| `collects` |  | 排序 |
| `--type` | `all` \| `video` \| `image` |  | 类型 |
| `--time` | `all` \| `day` \| `week` \| `half_year` |  | 时间范围 |

### item list

我发布的笔记，带审核状态。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `xhs_item_list`。

```
catbus xhs item list
```

### item media

笔记的媒体地址。只读 · 需要登录。输出 `Media[]`。MCP 工具 `xhs_item_media`。

```
catbus xhs item media <item>
```

- `item`：笔记：ID 或 URL

### item download

下载笔记的媒体和信息。写操作 · 需要登录。输出 `File[]`。MCP 工具 `xhs_item_download`。

```
catbus xhs item download <item>
```

- `item`：笔记：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--dir` | string |  | 下载目录，默认当前目录 |
| `--overwrite` | boolean |  | 覆盖已有文件，默认跳过 |
| `--subdir` | `none` \| `id` \| `title` |  | 每条内容放进自己的子目录：none（默认）、id、title（按标题） |
| `--meta` | boolean |  | 同时把帖子信息写成 <platform>_<id>.json |
| `--comments` | string |  | 同时导出一级评论：条数或 all，默认不取（隐含 --meta） |
| `--replies` | string |  | 每条一级评论再取多少条回复：条数或 all，默认不取 |
| `--no-media` | boolean |  | 不下载媒体，只写帖子信息（隐含 --meta） |

### item publish

发布笔记。写操作 · 需要登录。输出 `Item`。MCP 工具 `xhs_item_publish`。

```
catbus xhs item publish
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--title` | string |  | 标题 |
| `--text` | string |  | 正文，@file 表示从文件读取 |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--video` | string |  | 视频（路径或 URL） |
| `--cover` | string |  | 封面（路径或 URL） |
| `--tag` | string（可重复） |  | 标签 |
| `--topic` | string（可重复） |  | 话题 |
| `--poi` | string |  | 地点 id |
| `--visibility` | `public` \| `private` | `public` | 可见范围 |
| `--schedule` | string |  | 定时发布（ISO 时间） |
| `--original` | boolean |  | 原创声明；不能和 --schedule 一起用 |
| `--ai-generated` | boolean |  | 添加「笔记含 AI 合成内容」声明；不能和 --schedule 一起用 |
| `--poi-name` | string |  | 地点名称（按它搜地点）；同时给 --poi 时取 id 相同的那个，否则取名称完全相同的 |

### comment list

评论列表，也用于商品评价。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `xhs_comment_list`。

```
catbus xhs comment list <item>
```

- `item`：笔记：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--product` | boolean |  | 把参数当作商品，列出商品评价 |

> --product 规划中

### comment replies

评论的回复。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `xhs_comment_replies`。

```
catbus xhs comment replies <item> <comment>
```

- `item`：笔记：ID 或 URL
- `comment`：评论 ID

### feed list

推荐 / 热门 / 关注流。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `xhs_feed_list`。

```
catbus xhs feed list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--kind` | `recommend` | `recommend` | 流的种类 |
| `--category` | string |  | 分类 id，取值来自对应的 categories 命令 |

### feed categories

推荐流分类。只读 · 需要登录。输出 `Category[]`。MCP 工具 `xhs_feed_categories`。

```
catbus xhs feed categories
```

### live get

直播间信息。只读 · 需要登录。输出 `Live`。MCP 工具 `xhs_live_get`。

```
catbus xhs live get <room>
```

- `room`：直播间：ID 或 URL

### live list

直播列表。只读 · 需要登录 · 分页。输出 `Live[]`。MCP 工具 `xhs_live_list`。

```
catbus xhs live list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--category` | string |  | 分类 id，取值来自对应的 categories 命令 |

### live categories

直播分类。只读 · 需要登录。输出 `Category[]`。MCP 工具 `xhs_live_categories`。

```
catbus xhs live categories
```

### live listen

监听弹幕、礼物、进场等事件。只读 · 需要登录 · 长连接（jsonl）。输出 `Event`。MCP 工具 `xhs_live_listen`。

```
catbus xhs live listen <room>
```

- `room`：直播间：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

### live send

发弹幕，或用 --gift 送礼。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `xhs_live_send`。

```
catbus xhs live send <room> [text]
```

- `room`：直播间：ID 或 URL
- `text`（可选）：弹幕内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--gift` | string |  | 礼物 id，取值来自 live gifts |
| `--count` | number |  | 礼物数量 |

> --gift 规划中

### live gifts

礼物列表。只读 · 需要登录。输出 `Gift[]`。MCP 工具 `xhs_live_gifts`。

```
catbus xhs live gifts <room>
```

- `room`：直播间：ID 或 URL

### live products

直播间商品。只读 · 需要登录。输出 `Item[]`。MCP 工具 `xhs_live_products`。

```
catbus xhs live products <room>
```

- `room`：直播间：ID 或 URL

### keyword suggest

搜索联想词。只读 · 需要登录。输出 `Keyword[]`。MCP 工具 `xhs_keyword_suggest`。

```
catbus xhs keyword suggest <prefix>
```

- `prefix`：输入的前缀

### keyword hot

热搜词。只读 · 需要登录。输出 `Keyword[]`。MCP 工具 `xhs_keyword_hot`。

```
catbus xhs keyword hot
```

### notice list

通知列表。只读 · 需要登录 · 分页。输出 `Notice[]`。MCP 工具 `xhs_notice_list`。

```
catbus xhs notice list
```

### notice count

未读通知数。只读 · 需要登录。输出 `NoticeCount`。MCP 工具 `xhs_notice_count`。

```
catbus xhs notice count
```

### msg list

会话列表。只读 · 需要登录 · 分页。输出 `Conversation[]`。MCP 工具 `xhs_msg_list`。

```
catbus xhs msg list
```

> 含群聊，群聊会话 id 为 group:<群 id>

### msg history

会话的消息记录。只读 · 需要登录 · 分页。输出 `Message[]`。MCP 工具 `xhs_msg_history`。

```
catbus xhs msg history <conversation>
```

- `conversation`：会话 ID

> 单聊传对方 id，群聊传 group:<群 id>

### msg send

发私信；--item 表示联系商品的卖家或客服。写操作 · 需要登录。输出 `Message`。MCP 工具 `xhs_msg_send`。

```
catbus xhs msg send [text]
```

- `text`（可选）：消息内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--to` | string |  | 收信用户 |
| `--conversation` | string |  | 会话 ID |
| `--item` | string |  | 商品：ID 或 URL |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--video` | string |  | 视频（路径或 URL） |

### msg listen

监听新消息。只读 · 需要登录 · 长连接（jsonl）。输出 `Message`。MCP 工具 `xhs_msg_listen`。

```
catbus xhs msg listen
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

### msg read

标记会话已读。写操作 · 需要登录。输出 `{id}`。MCP 工具 `xhs_msg_read`。

```
catbus xhs msg read <conversation>
```

- `conversation`：会话 ID

### msg revoke

撤回消息。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `xhs_msg_revoke`。

```
catbus xhs msg revoke <conversation> <message>
```

- `conversation`：会话 ID
- `message`：消息 ID

### msg delete

删除会话。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `xhs_msg_delete`。

```
catbus xhs msg delete <conversation>
```

- `conversation`：会话 ID

### media upload

上传媒体。写操作 · 需要登录。输出 `Media`。MCP 工具 `xhs_media_upload`。

```
catbus xhs media upload <file>
```

- `file`：本地文件路径

### folder list

收藏夹列表。只读 · 需要登录 · 分页。输出 `Folder[]`。MCP 工具 `xhs_folder_list`。

```
catbus xhs folder list [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

> 只列公开的收藏夹（上游只有这一个接口），收藏夹里的笔记上游没有

### topic search

搜索话题。只读 · 需要登录 · 分页。输出 `Topic[]`。MCP 工具 `xhs_topic_search`。

```
catbus xhs topic search <keyword>
```

- `keyword`：关键词

### poi search

搜索地点。只读 · 需要登录 · 分页。输出 `Poi[]`。MCP 工具 `xhs_poi_search`。

```
catbus xhs poi search <keyword>
```

- `keyword`：关键词
