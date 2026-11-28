# 抖音（douyin）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/douyin.md`。

别名：`dy`。{item} 在这里指「作品」。默认端 `web`。限速：相邻调用至少间隔 2 秒。

- 只读（29）：`auth status`、`auth list`、`user get`、`user search`、`user items`、`user likes`、`user followers`、`user following`、`item get`、`item search`、`item list`、`item media`、`product get`、`comment list`、`comment replies`、`feed list`、`live get`、`live list`、`live search`、`live categories`、`live listen`、`live history`、`live rank`、`live products`、`live media`、`keyword hot`、`notice list`、`msg listen`、`folder list`
- 写入（12）：`auth use`、`item download`、`item like`、`item unlike`、`item collect`、`item uncollect`、`item publish`、`comment add`、`live send`、`live like`、`msg send`、`media upload`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `douyin_auth_status`。

```
catbus douyin auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `douyin_auth_list`。

```
catbus douyin auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `douyin_auth_use`。

```
catbus douyin auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `douyin_user_get`。

```
catbus douyin user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user search

搜索用户。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `douyin_user_search`。

```
catbus douyin user search <keyword>
```

- `keyword`：关键词

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--fans` | `0_1k` \| `1k_1w` \| `1w_10w` \| `10w_100w` \| `100w_` |  | 粉丝数区间 |
| `--user-type` | `common` \| `enterprise` \| `personal` |  | 用户类型：普通 / 企业 / 个人认证 |

### user items

用户发布的作品。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `douyin_user_items`。

```
catbus douyin user items <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user likes

用户点赞的作品。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `douyin_user_likes`。

```
catbus douyin user likes [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### user followers

粉丝列表。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `douyin_user_followers`。

```
catbus douyin user followers [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### user following

关注列表。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `douyin_user_following`。

```
catbus douyin user following [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### item get

作品详情。只读 · 需要登录。输出 `Item`。MCP 工具 `douyin_item_get`。

```
catbus douyin item get <item>
```

- `item`：作品：ID 或 URL

### item search

搜索作品。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `douyin_item_search`。

```
catbus douyin item search <keyword>
```

- `keyword`：关键词

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--sort` | `general` \| `popular` \| `latest` |  | 排序 |
| `--time` | `all` \| `day` \| `week` \| `half_year` |  | 时间范围 |
| `--type` | `all` \| `video` \| `image` |  | 类型 |
| `--length` | `all` \| `short` \| `medium` \| `long` |  | 视频时长：1 分钟内 / 1–5 分钟 / 5 分钟以上 |
| `--range` | `all` \| `seen` \| `unseen` \| `following` |  | 搜索范围：看过 / 没看过 / 关注的人 |

> --type video 走视频频道搜索，其余走综合频道；--type image 只要图文

### item list

我发布的作品，带审核状态。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `douyin_item_list`。

```
catbus douyin item list
```

> 取发布页的作品预览（work_list）；定时未发布的作品 status 为 draft

### item media

作品的媒体地址。只读 · 需要登录。输出 `Media[]`。MCP 工具 `douyin_item_media`。

```
catbus douyin item media <item>
```

- `item`：作品：ID 或 URL

### item download

下载作品的媒体和信息。写操作 · 需要登录。输出 `File[]`。MCP 工具 `douyin_item_download`。

```
catbus douyin item download <item>
```

- `item`：作品：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--dir` | string |  | 下载目录，默认当前目录 |
| `--overwrite` | boolean |  | 覆盖已有文件，默认跳过 |
| `--subdir` | `none` \| `id` \| `title` |  | 每条内容放进自己的子目录：none（默认）、id、title（按标题） |
| `--meta` | boolean |  | 同时把帖子信息写成 <platform>_<id>.json |
| `--comments` | string |  | 同时导出一级评论：条数或 all，默认不取（隐含 --meta） |
| `--replies` | string |  | 每条一级评论再取多少条回复：条数或 all，默认不取 |
| `--no-media` | boolean |  | 不下载媒体，只写帖子信息（隐含 --meta） |

### item like

点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `douyin_item_like`。

```
catbus douyin item like <item>
```

- `item`：作品：ID 或 URL

### item unlike

取消点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `douyin_item_unlike`。

```
catbus douyin item unlike <item>
```

- `item`：作品：ID 或 URL

### item collect

收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `douyin_item_collect`。

```
catbus douyin item collect <item>
```

- `item`：作品：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--folder` | string |  | 收藏后移进这个收藏夹（ID 或名字） |

### item uncollect

取消收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `douyin_item_uncollect`。

```
catbus douyin item uncollect <item>
```

- `item`：作品：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--folder` | string |  | 只从这个收藏夹移出，仍保留收藏（ID 或名字） |

### item publish

发布作品。写操作 · 需要登录。输出 `Item`。MCP 工具 `douyin_item_publish`。

```
catbus douyin item publish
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
| `--mention` | string（可重复） |  | @ 的用户 |
| `--poi` | string |  | 地点 id |
| `--visibility` | `public` \| `private` \| `friends` | `public` | 可见范围 |
| `--schedule` | string |  | 定时发布（ISO 时间） |
| `--poi-name` | string |  | 地点名称，配合 --poi |
| `--series` | string |  | 加入合集（合集 ID） |
| `--hotspot` | string |  | 关联热点（热点词） |
| `--no-download` | boolean |  | 不允许别人下载 |
| `--ai-generated` | boolean |  | 添加「内容由 AI 生成」声明 |

### product get

商品详情。只读 · 需要登录。输出 `Item`。MCP 工具 `douyin_product_get`。

```
catbus douyin product get <product>
```

- `product`：商品：ID 或 URL

> 上游的商品接口只给详情图、规格和跳转链接：只有标题、图片和价格，其余字段为空

### comment list

评论列表，也用于商品评价。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `douyin_comment_list`。

```
catbus douyin comment list <item>
```

- `item`：作品：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--product` | boolean |  | 把参数当作商品，列出商品评价 |
| `--label` | string |  | 商品评价按标签筛选（标签名或 id，如 好评、有图） |

### comment replies

评论的回复。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `douyin_comment_replies`。

```
catbus douyin comment replies <item> <comment>
```

- `item`：作品：ID 或 URL
- `comment`：评论 ID

### comment add

发表评论。写操作 · 需要登录。输出 `Comment`。MCP 工具 `douyin_comment_add`。

```
catbus douyin comment add <item> <text>
```

- `item`：作品：ID 或 URL
- `text`：评论内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--reply-to` | string |  | 回复某条评论（评论 ID） |

### feed list

推荐 / 热门 / 关注流。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `douyin_feed_list`。

```
catbus douyin feed list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--kind` | `recommend` \| `hot` \| `following` | `recommend` | 流的种类 |

> hot、following 规划中

### live get

直播间信息。只读 · 需要登录。输出 `Live`。MCP 工具 `douyin_live_get`。

```
catbus douyin live get <room>
```

- `room`：直播间：ID 或 URL

### live list

直播列表。只读 · 需要登录 · 分页。输出 `Live[]`。MCP 工具 `douyin_live_list`。

```
catbus douyin live list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--category` | string |  | 分类 id，取值来自对应的 categories 命令 |

> 非上游：请求按直播网页版补的（webcast/feed、webcast/web/partition/detail/room/v2），没有对拍；不带 --category 是首页推荐流，带 --category 是分区页（取值为 live categories 的 id、分区名或分区页链接）

### live search

搜索直播。只读 · 需要登录 · 分页。输出 `Live[]`。MCP 工具 `douyin_live_search`。

```
catbus douyin live search <keyword>
```

- `keyword`：关键词

### live categories

直播分类。只读 · 需要登录。输出 `Category[]`。MCP 工具 `douyin_live_categories`。

```
catbus douyin live categories
```

> 非上游：取自直播网页版首页 HTML 里的分区栏，没有对拍；网页版只给出部分分区的子分区

### live listen

监听弹幕、礼物、进场等事件。只读 · 需要登录 · 长连接（jsonl）。输出 `Event`。MCP 工具 `douyin_live_listen`。

```
catbus douyin live listen <room>
```

- `room`：直播间：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

### live history

最近的弹幕。只读 · 需要登录。输出 `Event[]`。MCP 工具 `douyin_live_history`。

```
catbus douyin live history <room>
```

- `room`：直播间：ID 或 URL

> 只有进房时 im/fetch 带回的最近 15 条

### live send

发弹幕，或用 --gift 送礼。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `douyin_live_send`。

```
catbus douyin live send <room> [text]
```

- `room`：直播间：ID 或 URL
- `text`（可选）：弹幕内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--gift` | string |  | 礼物 id，取值来自 live gifts |
| `--count` | number |  | 礼物数量 |

> --gift 规划中

### live like

直播间点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `douyin_live_like`。

```
catbus douyin live like <room>
```

- `room`：直播间：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--count` | number |  | 一次点赞的次数，默认 1 |

### live rank

直播间排行榜。只读 · 需要登录。输出 `Rank[]`。MCP 工具 `douyin_live_rank`。

```
catbus douyin live rank <room>
```

- `room`：直播间：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--ranking` | `contribution` \| `thousand` | `contribution` | 榜单：贡献榜 / 千票榜 |

### live products

直播间商品。只读 · 需要登录。输出 `Item[]`。MCP 工具 `douyin_live_products`。

```
catbus douyin live products <room>
```

- `room`：直播间：ID 或 URL

### live media

直播流地址。只读 · 需要登录。输出 `Media[]`。MCP 工具 `douyin_live_media`。

```
catbus douyin live media <room>
```

- `room`：直播间：ID 或 URL

> 拉流地址取自房间资料（room/web/enter）

### keyword hot

热搜词。只读 · 需要登录。输出 `Keyword[]`。MCP 工具 `douyin_keyword_hot`。

```
catbus douyin keyword hot
```

> 非上游：上游没有热搜接口，请求按网页端热榜页补的（aweme/v1/web/hot/search/list），没有对拍；不含置顶词和实时上升热点

### notice list

通知列表。只读 · 需要登录 · 分页。输出 `Notice[]`。MCP 工具 `douyin_notice_list`。

```
catbus douyin notice list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--group` | `all` \| `fans` \| `mention` \| `comment` \| `like` \| `danmaku` |  | 通知分组，不带时为默认分组 |

### msg send

发私信；--item 表示联系商品的卖家或客服。写操作 · 需要登录。输出 `Message`。MCP 工具 `douyin_msg_send`。

```
catbus douyin msg send [text]
```

- `text`（可选）：消息内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--to` | string |  | 收信用户 |
| `--conversation` | string |  | 会话 ID |
| `--item` | string |  | 商品：ID 或 URL |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--video` | string |  | 视频（路径或 URL） |
| `--file` | string |  | 发文件（路径或 URL，≤10MB） |
| `--share` | string |  | 分享作品 / 用户名片 / 网页卡片（ID 或 URL） |

### msg listen

监听新消息。只读 · 需要登录 · 长连接（jsonl）。输出 `Message`。MCP 工具 `douyin_msg_listen`。

```
catbus douyin msg listen
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

### media upload

上传媒体。写操作 · 需要登录。输出 `Media`。MCP 工具 `douyin_media_upload`。

```
catbus douyin media upload <file>
```

- `file`：本地文件路径

### folder list

收藏夹列表。只读 · 需要登录 · 分页。输出 `Folder[]`。MCP 工具 `douyin_folder_list`。

```
catbus douyin folder list [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me
