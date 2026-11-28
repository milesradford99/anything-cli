# 快手（kuaishou）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/kuaishou.md`。

别名：`ks`。{item} 在这里指「作品」。默认端 `web`。限速：相邻调用至少间隔 2 秒。

- 只读（26）：`auth status`、`auth list`、`user get`、`user search`、`user items`、`user likes`、`user collects`、`user followers`、`user following`、`item get`、`item search`、`item related`、`item list`、`item media`、`comment list`、`comment replies`、`feed list`、`live get`、`live list`、`live categories`、`live listen`、`live gifts`、`live media`、`live replays`、`keyword hot`、`notice count`
- 写入（4）：`auth use`、`item download`、`item publish`、`media upload`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `kuaishou_auth_status`。

```
catbus kuaishou auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `kuaishou_auth_list`。

```
catbus kuaishou auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `kuaishou_auth_use`。

```
catbus kuaishou auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `kuaishou_user_get`。

```
catbus kuaishou user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user search

搜索用户。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `kuaishou_user_search`。

```
catbus kuaishou user search <keyword>
```

- `keyword`：关键词

### user items

用户发布的作品。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `kuaishou_user_items`。

```
catbus kuaishou user items <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user likes

用户点赞的作品。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `kuaishou_user_likes`。

```
catbus kuaishou user likes [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

> 只支持 me

### user collects

用户收藏的作品。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `kuaishou_user_collects`。

```
catbus kuaishou user collects [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

### user followers

粉丝列表。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `kuaishou_user_followers`。

```
catbus kuaishou user followers [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

> 只支持 me

### user following

关注列表。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `kuaishou_user_following`。

```
catbus kuaishou user following [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

> 只支持 me

### item get

作品详情。只读 · 需要登录。输出 `Item`。MCP 工具 `kuaishou_item_get`。

```
catbus kuaishou item get <item>
```

- `item`：作品：ID 或 URL

### item search

搜索作品。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `kuaishou_item_search`。

```
catbus kuaishou item search <keyword>
```

- `keyword`：关键词

> 没有筛选（--sort / --type / --time），只按关键词搜

### item related

相关推荐。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `kuaishou_item_related`。

```
catbus kuaishou item related <item>
```

- `item`：作品：ID 或 URL

### item list

我发布的作品，带审核状态。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `kuaishou_item_list`。

```
catbus kuaishou item list
```

### item media

作品的媒体地址。只读 · 需要登录。输出 `Media[]`。MCP 工具 `kuaishou_item_media`。

```
catbus kuaishou item media <item>
```

- `item`：作品：ID 或 URL

### item download

下载作品的媒体和信息。写操作 · 需要登录。输出 `File[]`。MCP 工具 `kuaishou_item_download`。

```
catbus kuaishou item download <item>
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

### item publish

发布作品。写操作 · 需要登录。输出 `Item`。MCP 工具 `kuaishou_item_publish`。

```
catbus kuaishou item publish
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--title` | string |  | 标题 |
| `--text` | string |  | 正文，@file 表示从文件读取 |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--video` | string |  | 视频（路径或 URL） |
| `--tag` | string（可重复） |  | 标签 |
| `--topic` | string（可重复） |  | 话题 |
| `--visibility` | `public` \| `private` \| `friends` | `public` | 可见范围 |
| `--schedule` | string |  | 定时发布（ISO 时间） |

> 不支持 --cover、--mention、--poi、--category、--price；--image 1～31 张（每张不超过 15MB），与 --video 二选一

### comment list

评论列表，也用于商品评价。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `kuaishou_comment_list`。

```
catbus kuaishou comment list <item>
```

- `item`：作品：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--product` | boolean |  | 把参数当作商品，列出商品评价 |

> --product 规划中

### comment replies

评论的回复。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `kuaishou_comment_replies`。

```
catbus kuaishou comment replies <item> <comment>
```

- `item`：作品：ID 或 URL
- `comment`：评论 ID

> 上游的二级评论接口只核对过一组抓包参数，其余评论的结果没有经过上游核对

### feed list

推荐 / 热门 / 关注流。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `kuaishou_feed_list`。

```
catbus kuaishou feed list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--kind` | `recommend` \| `following` | `recommend` | 流的种类 |

> following 只有首屏

### live get

直播间信息。只读 · 需要登录。输出 `Live`。MCP 工具 `kuaishou_live_get`。

```
catbus kuaishou live get <room>
```

- `room`：直播间：ID 或 URL

> 直播首页里没有的直播间按主播 ID 查直播间页的 live_api/liveroom/livedetail（非上游，没有对拍）

### live list

直播列表。只读 · 需要登录 · 分页。输出 `Live[]`。MCP 工具 `kuaishou_live_list`。

```
catbus kuaishou live list
```

### live categories

直播分类。只读 · 需要登录。输出 `Category[]`。MCP 工具 `kuaishou_live_categories`。

```
catbus kuaishou live categories
```

### live listen

监听弹幕、礼物、进场等事件。只读 · 需要登录 · 长连接（jsonl）。输出 `Event`。MCP 工具 `kuaishou_live_listen`。

```
catbus kuaishou live listen <room>
```

- `room`：直播间：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

> 直播首页里没有的直播间按主播 ID 查直播间页的 live_api/liveroom/livedetail（非上游，没有对拍）

### live gifts

礼物列表。只读 · 需要登录。输出 `Gift[]`。MCP 工具 `kuaishou_live_gifts`。

```
catbus kuaishou live gifts <room>
```

- `room`：直播间：ID 或 URL

> 直播首页里没有的直播间按主播 ID 查直播间页的 live_api/liveroom/livedetail（非上游，没有对拍）

### live media

直播流地址。只读 · 需要登录。输出 `Media[]`。MCP 工具 `kuaishou_live_media`。

```
catbus kuaishou live media <room>
```

- `room`：直播间：ID 或 URL

> 非上游：直播流地址取自直播间页的 live_api/liveroom/livedetail（playUrls），没有对拍；没开播时为空

### live replays

直播回放。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `kuaishou_live_replays`。

```
catbus kuaishou live replays <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### keyword hot

热搜词。只读 · 需要登录。输出 `Keyword[]`。MCP 工具 `kuaishou_keyword_hot`。

```
catbus kuaishou keyword hot
```

> 非上游：上游没有热榜接口，请求按旧版网页端首页补的（GraphQL visionHotRank），没有对拍；新版网页端已不展示热榜，接口随时可能下线；不含置顶词

### notice count

未读通知数。只读 · 需要登录。输出 `NoticeCount`。MCP 工具 `kuaishou_notice_count`。

```
catbus kuaishou notice count
```

### media upload

上传媒体。写操作 · 需要登录。输出 `Media`。MCP 工具 `kuaishou_media_upload`。

```
catbus kuaishou media upload <file>
```

- `file`：本地文件路径
