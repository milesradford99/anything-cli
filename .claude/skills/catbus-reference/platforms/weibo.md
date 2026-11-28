# 微博（weibo）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/weibo.md`。

别名：`wb`。{item} 在这里指「微博」。默认端 `web`。限速：相邻调用至少间隔 1.5 秒。

- 只读（9）：`auth status`、`auth list`、`user get`、`user items`、`item get`、`item search`、`comment list`、`feed list`、`keyword hot`
- 写入（3）：`auth use`、`item publish`、`media upload`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `weibo_auth_status`。

```
catbus weibo auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `weibo_auth_list`。

```
catbus weibo auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `weibo_auth_use`。

```
catbus weibo auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `weibo_user_get`。

```
catbus weibo user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user items

用户发布的微博。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `weibo_user_items`。

```
catbus weibo user items <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### item get

微博详情。只读 · 需要登录。输出 `Item`。MCP 工具 `weibo_item_get`。

```
catbus weibo item get <item>
```

- `item`：微博：ID 或 URL

### item search

搜索微博。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `weibo_item_search`。

```
catbus weibo item search <keyword>
```

- `keyword`：关键词

> 主站 s.weibo.com 综合搜索，登录态下可翻页（cursor 即页码）

### item publish

发布微博。写操作 · 需要登录。输出 `Item`。MCP 工具 `weibo_item_publish`。

```
catbus weibo item publish
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--text` | string |  | 正文，@file 表示从文件读取 |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--video` | string |  | 视频（路径或 URL） |
| `--topic` | string（可重复） |  | 话题 |
| `--visibility` | `public` \| `private` \| `friends` \| `fans` | `public` | 可见范围 |
| `--poi-name` | string |  | 地点名称，发成「#名称[地点]#」的地点标签 |

### comment list

评论列表，也用于商品评价。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `weibo_comment_list`。

```
catbus weibo comment list <item>
```

- `item`：微博：ID 或 URL

> 只有一级评论

### feed list

推荐 / 热门 / 关注流。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `weibo_feed_list`。

```
catbus weibo feed list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--kind` | `recommend` \| `following` | `recommend` | 流的种类 |

> 热门（hot）与推荐是同一条流，用 recommend；只支持登录账号

### keyword hot

热搜词。只读 · 需要登录。输出 `Keyword[]`。MCP 工具 `weibo_keyword_hot`。

```
catbus weibo keyword hot
```

> 非上游：上游没有热搜接口，请求按网页端热搜榜补的（weibo.com/ajax/side/hotSearch），没有对拍；去掉广告位，不含置顶词

### media upload

上传媒体。写操作 · 需要登录。输出 `Media`。MCP 工具 `weibo_media_upload`。

```
catbus weibo media upload <file>
```

- `file`：本地文件路径
