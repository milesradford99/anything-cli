# X（x）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/x.md`。

别名：`twitter`。{item} 在这里指「推文」。默认端 `web`。限速：相邻调用至少间隔 1.5 秒。

- 只读（12）：`auth status`、`auth list`、`user get`、`user search`、`user items`、`item get`、`item search`、`item media`、`comment list`、`feed list`、`msg list`、`msg history`
- 写入（19）：`auth use`、`user follow`、`user unfollow`、`item download`、`item like`、`item unlike`、`item collect`、`item uncollect`、`item repost`、`item unrepost`、`item publish`、`item delete`、`comment add`、`comment delete`、`comment like`、`comment unlike`、`media upload`、`article publish`、`article delete`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `x_auth_status`。

```
catbus x auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `x_auth_list`。

```
catbus x auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `x_auth_use`。

```
catbus x auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `x_user_get`。

```
catbus x user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user search

搜索用户。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `x_user_search`。

```
catbus x user search <keyword>
```

- `keyword`：关键词

### user items

用户发布的推文。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `x_user_items`。

```
catbus x user items <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user follow

关注。写操作 · 需要登录。输出 `{id}`。MCP 工具 `x_user_follow`。

```
catbus x user follow <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user unfollow

取消关注。写操作 · 需要登录。输出 `{id}`。MCP 工具 `x_user_unfollow`。

```
catbus x user unfollow <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### item get

推文详情。只读 · 需要登录。输出 `Item`。MCP 工具 `x_item_get`。

```
catbus x item get <item>
```

- `item`：推文：ID 或 URL

### item search

搜索推文。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `x_item_search`。

```
catbus x item search <keyword>
```

- `keyword`：关键词

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--sort` | `general` \| `latest` |  | 排序 |
| `--type` | `all` \| `video` \| `image` |  | 类型 |

> --type video / image 走媒体搜索，按类型过滤，不能和 --sort latest 一起用

### item media

推文的媒体地址。只读 · 需要登录。输出 `Media[]`。MCP 工具 `x_item_media`。

```
catbus x item media <item>
```

- `item`：推文：ID 或 URL

### item download

下载推文的媒体和信息。写操作 · 需要登录。输出 `File[]`。MCP 工具 `x_item_download`。

```
catbus x item download <item>
```

- `item`：推文：ID 或 URL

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

点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `x_item_like`。

```
catbus x item like <item>
```

- `item`：推文：ID 或 URL

### item unlike

取消点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `x_item_unlike`。

```
catbus x item unlike <item>
```

- `item`：推文：ID 或 URL

### item collect

收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `x_item_collect`。

```
catbus x item collect <item>
```

- `item`：推文：ID 或 URL

### item uncollect

取消收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `x_item_uncollect`。

```
catbus x item uncollect <item>
```

- `item`：推文：ID 或 URL

### item repost

转发。写操作 · 需要登录。输出 `{id}`。MCP 工具 `x_item_repost`。

```
catbus x item repost <item>
```

- `item`：推文：ID 或 URL

### item unrepost

取消转发。写操作 · 需要登录。输出 `{id}`。MCP 工具 `x_item_unrepost`。

```
catbus x item unrepost <item>
```

- `item`：推文：ID 或 URL

### item publish

发布推文。写操作 · 需要登录。输出 `Item`。MCP 工具 `x_item_publish`。

```
catbus x item publish
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--text` | string |  | 正文，@file 表示从文件读取 |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--video` | string |  | 视频（路径或 URL） |
| `--visibility` | `public` | `public` | 可见范围 |
| `--quote` | string |  | 引用一条内容：ID 或 URL |
| `--thread` | string（可重复） |  | thread 的后续各条，依次回复上一条 |

> 正文超过 280 权重时自动按长推发（需要 Premium）；--thread 发 thread

### item delete

删除推文。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `x_item_delete`。

```
catbus x item delete <item>
```

- `item`：推文：ID 或 URL

### comment list

评论列表，也用于商品评价。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `x_comment_list`。

```
catbus x comment list <item>
```

- `item`：推文：ID 或 URL

### comment add

发表评论。写操作 · 需要登录。输出 `Comment`。MCP 工具 `x_comment_add`。

```
catbus x comment add <item> <text>
```

- `item`：推文：ID 或 URL
- `text`：评论内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--reply-to` | string |  | 回复某条评论（评论 ID） |

### comment delete

删除评论。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `x_comment_delete`。

```
catbus x comment delete <item> <comment>
```

- `item`：推文：ID 或 URL
- `comment`：评论 ID

### comment like

点赞评论。写操作 · 需要登录。输出 `{id}`。MCP 工具 `x_comment_like`。

```
catbus x comment like <item> <comment>
```

- `item`：推文：ID 或 URL
- `comment`：评论 ID

### comment unlike

取消点赞评论。写操作 · 需要登录。输出 `{id}`。MCP 工具 `x_comment_unlike`。

```
catbus x comment unlike <item> <comment>
```

- `item`：推文：ID 或 URL
- `comment`：评论 ID

### feed list

推荐 / 热门 / 关注流。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `x_feed_list`。

```
catbus x feed list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--kind` | `recommend` \| `following` | `recommend` | 流的种类 |

> following 规划中

### msg list

会话列表。只读 · 需要登录 · 分页。输出 `Conversation[]`。MCP 工具 `x_msg_list`。

```
catbus x msg list
```

> 只取收件箱首页（最近 20 个会话），上游没有翻页

### msg history

会话的消息记录。只读 · 需要登录 · 分页。输出 `Message[]`。MCP 工具 `x_msg_history`。

```
catbus x msg history <conversation>
```

- `conversation`：会话 ID

> 消息端到端加密，只给出占位消息

### media upload

上传媒体。写操作 · 需要登录。输出 `Media`。MCP 工具 `x_media_upload`。

```
catbus x media upload <file>
```

- `file`：本地文件路径

### article publish

发文章（Premium 长文）：建草稿，写标题、正文、封面，再发布。写操作 · 需要登录。输出 `{id url}`。MCP 工具 `x_article_publish`。

```
catbus x article publish
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--title` | string |  | 标题，不给时取正文第一行的 # 标题 |
| `--text` | string | **必填** | 正文（Markdown），@file 表示从文件读取；独占一行的 ![](图片) 会上传成插图，相对路径按该文件所在目录解析 |
| `--cover` | string |  | 封面（路径或 URL） |

### article delete

删文章（草稿或已发布的）。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `x_article_delete`。

```
catbus x article delete <article>
```

- `article`：文章：ID 或 URL
