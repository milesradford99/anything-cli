# B 站（bilibili）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/bilibili.md`。

别名：`bili`、`b`。{item} 在这里指「稿件」。默认端 `web`。限速：相邻调用至少间隔 1 秒。

- 只读（29）：`auth status`、`auth list`、`user get`、`user search`、`user items`、`item get`、`item search`、`item related`、`item list`、`item media`、`item categories`、`item subtitles`、`comment list`、`comment replies`、`feed list`、`live get`、`live list`、`live search`、`live categories`、`live listen`、`live history`、`live gifts`、`live media`、`keyword hot`、`folder list`、`folder items`、`series list`、`danmaku list`、`draft get`
- 写入（27）：`auth use`、`user update`、`item download`、`item like`、`item unlike`、`item collect`、`item uncollect`、`item publish`、`item delete`、`item edit`、`item coin`、`item triple`、`comment add`、`comment delete`、`comment pin`、`comment unpin`、`live send`、`live start`、`live stop`、`media upload`、`series add`、`series sort`、`danmaku send`、`dynamic publish`、`dynamic delete`、`article publish`、`draft delete`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `bilibili_auth_status`。

```
catbus bilibili auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `bilibili_auth_list`。

```
catbus bilibili auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `bilibili_auth_use`。

```
catbus bilibili auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `bilibili_user_get`。

```
catbus bilibili user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

### user search

搜索用户。只读 · 需要登录 · 分页。输出 `User[]`。MCP 工具 `bilibili_user_search`。

```
catbus bilibili user search <keyword>
```

- `keyword`：关键词

### user items

用户发布的稿件。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `bilibili_user_items`。

```
catbus bilibili user items <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--sort` | `latest` \| `views` \| `collects` |  | 排序 |
| `--keyword` | string |  | 只看投稿里匹配关键词的 |

### user update

修改当前账号的资料。**危险操作，需 `-y`** · 需要登录。输出 `User`。MCP 工具 `bilibili_user_update`。

```
catbus bilibili user update
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--name` | string |  | 昵称 |
| `--avatar` | string |  | 头像：本地文件或 URL |
| `--bio` | string |  | 简介 / 签名，空字符串表示清空 |

> 非上游：上游没有改资料的接口，请求按网页端个人中心 account.bilibili.com 补的，没有对拍。改昵称每次扣 6 个硬币（从没设过昵称的账号免费一次），需要确认；签名最多 70 字，改完要审核；头像只收 png / jpg，不超过 2MB

### item get

稿件详情。只读 · 需要登录。输出 `Item`。MCP 工具 `bilibili_item_get`。

```
catbus bilibili item get <item>
```

- `item`：稿件：ID 或 URL

### item search

搜索稿件。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `bilibili_item_search`。

```
catbus bilibili item search <keyword>
```

- `keyword`：关键词

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--sort` | `general` \| `views` \| `latest` \| `collects` |  | 排序 |
| `--type` | `video` \| `article` |  | 类型 |

### item related

相关推荐。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `bilibili_item_related`。

```
catbus bilibili item related <item>
```

- `item`：稿件：ID 或 URL

### item list

我发布的稿件，带审核状态。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `bilibili_item_list`。

```
catbus bilibili item list
```

### item media

稿件的媒体地址。只读 · 需要登录。输出 `Media[]`。MCP 工具 `bilibili_item_media`。

```
catbus bilibili item media <item>
```

- `item`：稿件：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--all-tracks` | boolean |  | 返回 DASH 的全部轨道（各画质、编码的视频轨和全部音频轨），不只挑最高画质的一路 |

### item download

下载稿件的媒体和信息。写操作 · 需要登录。输出 `File[]`。MCP 工具 `bilibili_item_download`。

```
catbus bilibili item download <item>
```

- `item`：稿件：ID 或 URL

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

点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `bilibili_item_like`。

```
catbus bilibili item like <item>
```

- `item`：稿件：ID 或 URL

### item unlike

取消点赞。写操作 · 需要登录。输出 `{id}`。MCP 工具 `bilibili_item_unlike`。

```
catbus bilibili item unlike <item>
```

- `item`：稿件：ID 或 URL

### item collect

收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `bilibili_item_collect`。

```
catbus bilibili item collect <item>
```

- `item`：稿件：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--folder` | string |  | 收藏夹 id，多个用逗号分隔；取值来自 folder list |

### item uncollect

取消收藏。写操作 · 需要登录。输出 `{id}`。MCP 工具 `bilibili_item_uncollect`。

```
catbus bilibili item uncollect <item>
```

- `item`：稿件：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--folder` | string |  | 收藏夹 id，多个用逗号分隔；取值来自 folder list |

### item publish

发布稿件。写操作 · 需要登录。输出 `Item`。MCP 工具 `bilibili_item_publish`。

```
catbus bilibili item publish
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--title` | string |  | 标题 |
| `--text` | string |  | 正文，@file 表示从文件读取 |
| `--video` | string |  | 视频（路径或 URL） |
| `--cover` | string |  | 封面（路径或 URL） |
| `--tag` | string（可重复） |  | 标签 |
| `--category` | string |  | 分类 id，取值来自对应的 categories 命令 |
| `--visibility` | `public` \| `private` | `public` | 可见范围 |
| `--schedule` | string |  | 定时发布（ISO 时间） |
| `--cover43` | string |  | 4:3 封面图片路径（稿件列表页）；B 站双封面，和 --cover 各给一张 |
| `--series` | string |  | 发布后加进合集（合集 ID 或合集链接）；挂到合集第一个小节下 |
| `--source` | string |  | 转载来源；给出时按转载投稿，不给为自制 |
| `--dynamic` | string |  | 同步到动态的文案 |
| `--allow-reprint` | boolean |  | 允许转载，默认禁止 |

### item delete

删除稿件。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `bilibili_item_delete`。

```
catbus bilibili item delete <item>
```

- `item`：稿件：ID 或 URL

> 需要人机验证（极验点选），catbus 还不能自动通过，会报 RISK_CONTROL

### item categories

稿件分类，即 --category 的取值。只读 · 需要登录。输出 `Category[]`。MCP 工具 `bilibili_item_categories`。

```
catbus bilibili item categories
```

### item edit

编辑稿件：更换视频，或改标题、简介、封面（16:9 / 4:3）、定时、标签、分区。写操作 · 需要登录。输出 `Item`。MCP 工具 `bilibili_item_edit`。

```
catbus bilibili item edit <item>
```

- `item`：稿件：BV 号、av 号或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--video` | string |  | 新视频文件；给出时替换原视频，不给则只改资料 |
| `--title` | string |  | 新标题，缺省沿用原标题 |
| `--text` | string |  | 新简介，缺省沿用原简介 |
| `--cover` | string |  | 新封面图片路径（16:9，播放页），缺省沿用原封面 |
| `--cover43` | string |  | 新封面图片路径（4:3，稿件列表页），缺省沿用原封面 |
| `--schedule` | string |  | 定时发布：ISO 时间，或 none 取消定时；缺省沿用原稿的定时 |
| `--tag` | string（可重复） |  | 新标签，可重复；缺省沿用原标签 |
| `--category` | string |  | 新分区 id，缺省沿用原分区 |
| `--visibility` | `public` \| `private` | `public` | 可见范围 |

> 只改资料时不用传 --video；封面分 16:9（--cover）与 4:3（--cover43）两张，缺省沿用原图；--schedule 改期、none 取消定时，缺省沿用原稿；提交后进入重新审核

### item coin

投币。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `bilibili_item_coin`。

```
catbus bilibili item coin <item>
```

- `item`：稿件：BV 号、av 号或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--count` | number | `1` | 投币数量，1 或 2 |
| `--like` | boolean |  | 同时点赞 |

### item triple

一键三连。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `bilibili_item_triple`。

```
catbus bilibili item triple <item>
```

- `item`：稿件：BV 号、av 号或 URL

### item subtitles

字幕。只读 · 需要登录。输出 `Subtitle[]`。MCP 工具 `bilibili_item_subtitles`。

```
catbus bilibili item subtitles <item>
```

- `item`：稿件：BV 号、av 号或 URL

### comment list

评论列表，也用于商品评价。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `bilibili_comment_list`。

```
catbus bilibili comment list <item>
```

- `item`：稿件（BV 号、av 号、aid、视频链接）、专栏（cv 号、专栏链接）或动态（链接、ID）

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--sort` | `popular` \| `latest` |  | 排序 |

> 支持视频、专栏、纯文字 / 转发动态及图文动态；图文动态通过非上游动态详情接口获取相簿评论区 ID，没有对拍

### comment replies

评论的回复。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `bilibili_comment_replies`。

```
catbus bilibili comment replies <item> <comment>
```

- `item`：稿件（BV 号、av 号、aid、视频链接）、专栏（cv 号、专栏链接）或动态（链接、ID）
- `comment`：根评论 ID（comment list 输出的 id）

> 非上游：楼中楼及动态详情接口，没有对拍；支持视频、专栏、图文动态根评论下的可见回复，纯文字和转发动态的楼中楼尚未验证，不支持

### comment add

发表评论。写操作 · 需要登录。输出 `Comment`。MCP 工具 `bilibili_comment_add`。

```
catbus bilibili comment add <item> <text>
```

- `item`：稿件（BV 号、av 号、视频链接）、专栏（cv 号、专栏链接）或动态（动态链接、动态 ID；只支持纯文字和转发动态）
- `text`：评论内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--reply-to` | string |  | 回复某条评论（评论 ID） |
| `--root` | string |  | 根评论 ID：回复楼中楼时用，--reply-to 给被回复的那条 |

> 动态只支持纯文字和转发：图文动态（带图）的评论区挂在相簿上，上游没有查相簿 ID 的接口；稿件、专栏不受影响

### comment delete

删除评论。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `bilibili_comment_delete`。

```
catbus bilibili comment delete <item> <comment>
```

- `item`：稿件（BV 号、av 号、视频链接）、专栏（cv 号、专栏链接）或动态（动态链接、动态 ID；只支持纯文字和转发动态）
- `comment`：评论 ID

> 动态只支持纯文字和转发：图文动态（带图）的评论区挂在相簿上，上游没有查相簿 ID 的接口；稿件、专栏不受影响

### comment pin

置顶评论。写操作 · 需要登录。输出 `{id}`。MCP 工具 `bilibili_comment_pin`。

```
catbus bilibili comment pin <item> <comment>
```

- `item`：稿件（BV 号、av 号、视频链接）、专栏（cv 号、专栏链接）或动态（动态链接、动态 ID；只支持纯文字和转发动态）
- `comment`：评论 ID（comment list 输出的 id）

### comment unpin

取消置顶评论。写操作 · 需要登录。输出 `{id}`。MCP 工具 `bilibili_comment_unpin`。

```
catbus bilibili comment unpin <item> <comment>
```

- `item`：稿件（BV 号、av 号、视频链接）、专栏（cv 号、专栏链接）或动态（动态链接、动态 ID；只支持纯文字和转发动态）
- `comment`：评论 ID（comment list 输出的 id）

### feed list

推荐 / 热门 / 关注流。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `bilibili_feed_list`。

```
catbus bilibili feed list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--kind` | `recommend` \| `hot` \| `following` | `recommend` | 流的种类 |

> following 非上游：上游没有动态流接口，请求按网页端动态页补的（x/polymer/web-dynamic/v1/feed/all），没有对拍；只列关注的人的视频投稿，需要登录

### live get

直播间信息。只读 · 需要登录。输出 `Live`。MCP 工具 `bilibili_live_get`。

```
catbus bilibili live get <room>
```

- `room`：直播间：房间号或 URL；也可以传主播（空间链接、uid:<mid>、me）

### live list

直播列表。只读 · 需要登录 · 分页。输出 `Live[]`。MCP 工具 `bilibili_live_list`。

```
catbus bilibili live list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--category` | string |  | 分类 id，取值来自对应的 categories 命令 |

> 非上游：上游没有直播列表接口，请求按网页端直播首页（getListV2）和分区页（second/getList，wbi 签名）补的，没有对拍；不带 --category 是首页推荐，--category 取 live categories 的父分区或子分区 id

### live search

搜索直播。只读 · 需要登录 · 分页。输出 `Live[]`。MCP 工具 `bilibili_live_search`。

```
catbus bilibili live search <keyword>
```

- `keyword`：关键词

### live categories

直播分类。只读 · 需要登录。输出 `Category[]`。MCP 工具 `bilibili_live_categories`。

```
catbus bilibili live categories
```

### live listen

监听弹幕、礼物、进场等事件。只读 · 需要登录 · 长连接（jsonl）。输出 `Event`。MCP 工具 `bilibili_live_listen`。

```
catbus bilibili live listen <room>
```

- `room`：直播间：房间号或 URL；也可以传主播（空间链接、uid:<mid>、me）

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

### live history

最近的弹幕。只读 · 需要登录。输出 `Event[]`。MCP 工具 `bilibili_live_history`。

```
catbus bilibili live history <room>
```

- `room`：直播间：房间号或 URL；也可以传主播（空间链接、uid:<mid>、me）

### live send

发弹幕，或用 --gift 送礼。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `bilibili_live_send`。

```
catbus bilibili live send <room> [text]
```

- `room`：直播间：房间号或 URL；也可以传主播（空间链接、uid:<mid>、me）
- `text`（可选）：弹幕内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--gift` | string |  | 礼物 id，取值来自 live gifts |
| `--count` | number |  | 礼物数量 |
| `--color` | string |  | 颜色：#RRGGBB 或十进制，默认白色 |
| `--font-size` | number |  | 字号：18 小、25 标准（默认） |
| `--position` | `scroll` \| `top` \| `bottom` |  | 位置：scroll 滚动（默认）、top 顶部、bottom 底部 |
| `--reply-user` | string |  | 回复的观众：UID 或空间链接 |

### live gifts

礼物列表。只读 · 需要登录。输出 `Gift[]`。MCP 工具 `bilibili_live_gifts`。

```
catbus bilibili live gifts <room>
```

- `room`：直播间：房间号或 URL；也可以传主播（空间链接、uid:<mid>、me）

### live media

直播流地址。只读 · 需要登录。输出 `Media[]`。MCP 工具 `bilibili_live_media`。

```
catbus bilibili live media <room>
```

- `room`：直播间：房间号或 URL；也可以传主播（空间链接、uid:<mid>、me）

### live start

开播。写操作 · 需要登录。输出 `{id push{url key}}`。MCP 工具 `bilibili_live_start`。

```
catbus bilibili live start
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--category` | string |  | 分类 id，取值来自对应的 categories 命令 |

### live stop

下播。写操作 · 需要登录。输出 `{id}`。MCP 工具 `bilibili_live_stop`。

```
catbus bilibili live stop
```

### keyword hot

热搜词。只读 · 需要登录。输出 `Keyword[]`。MCP 工具 `bilibili_keyword_hot`。

```
catbus bilibili keyword hot
```

> 非上游：上游没有热搜接口，请求按网页端搜索框补的（x/web-interface/wbi/search/square），没有对拍；最多 50 条，不含置顶词

### media upload

上传媒体。写操作 · 需要登录。输出 `Media`。MCP 工具 `bilibili_media_upload`。

```
catbus bilibili media upload <file>
```

- `file`：本地文件路径

### folder list

收藏夹列表。只读 · 需要登录 · 分页。输出 `Folder[]`。MCP 工具 `bilibili_folder_list`。

```
catbus bilibili folder list [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

> 只列用户自己创建的收藏夹，一次返回全部

### folder items

收藏夹里的稿件。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `bilibili_folder_items`。

```
catbus bilibili folder items <folder>
```

- `folder`：收藏夹：ID 或 folder list 输出的 url

> 非上游：上游没有收藏夹内容接口，请求按网页端收藏夹页补的（x/v3/fav/resource/list），没有对拍；只列出稿件

### series list

合集列表。只读 · 需要登录 · 分页。输出 `Series[]`。MCP 工具 `bilibili_series_list`。

```
catbus bilibili series list [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

> 非上游：创作中心合集管理接口（x2/creative/web/seasons），只能列自己的合集

### series add

把稿件加进合集。写操作 · 需要登录。输出 `{id}`。MCP 工具 `bilibili_series_add`。

```
catbus bilibili series add <series> <item>
```

- `series`：合集：合集 ID，或空间页合集链接（带 sid=）
- `item`：稿件：BV 号、av 号或 URL

> 非上游：x2/creative/web/season/section/episodes/add，只能加进自己创建的合集，挂到合集的第一个小节下

### series sort

按发布时间重排合集顺序。写操作 · 需要登录。输出 `{id moved}`。MCP 工具 `bilibili_series_sort`。

```
catbus bilibili series sort <series>
```

- `series`：合集：合集 ID，或空间页合集链接（带 sid=）

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--order` | `asc` \| `desc` | `asc` | asc 最早在前，desc 最新在前 |

> 非上游：x2/creative/web/season/section/edit，只改小节内顺序；合集自己的「排序方式」开关仍需网页端设置

### danmaku list

视频弹幕。只读 · 需要登录。输出 `Danmaku[]`。MCP 工具 `bilibili_danmaku_list`。

```
catbus bilibili danmaku list <item>
```

- `item`：稿件：BV 号、av 号或 URL

### danmaku send

发视频弹幕。写操作 · 需要登录。输出 `{id}`。MCP 工具 `bilibili_danmaku_send`。

```
catbus bilibili danmaku send <item> <text>
```

- `item`：稿件：BV 号、av 号或 URL
- `text`：弹幕内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--offset` | number | **必填** | 出现在视频的第几秒 |
| `--color` | string |  | 颜色：#RRGGBB 或十进制，默认白色 |
| `--font-size` | number |  | 字号：18 小、25 标准（默认） |
| `--position` | `scroll` \| `top` \| `bottom` |  | 位置：scroll 滚动（默认）、top 顶部、bottom 底部 |

### dynamic publish

发动态。写操作 · 需要登录。输出 `{id url}`。MCP 工具 `bilibili_dynamic_publish`。

```
catbus bilibili dynamic publish
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--text` | string | **必填** | 正文，@file 表示从文件读取 |
| `--image` | string（可重复） |  | 图片（路径或 URL） |

### dynamic delete

删动态。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `bilibili_dynamic_delete`。

```
catbus bilibili dynamic delete <id>
```

- `id`：动态：ID 或链接（dynamic publish 输出的 id、url）

### article publish

发专栏：先存草稿，再提交。写操作 · 需要登录。输出 `{id url}`。MCP 工具 `bilibili_article_publish`。

```
catbus bilibili article publish
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--title` | string | **必填** | 标题 |
| `--text` | string | **必填** | 正文（HTML），@file 表示从文件读取 |
| `--category` | string |  | 专栏分区 ID（数字），默认 0；catbus 没有专栏分区列表命令 |
| `--tag` | string（可重复） |  | 标签 |
| `--summary` | string |  | 摘要 |
| `--draft` | boolean |  | 只存草稿，不提交 |

### draft get

专栏草稿。只读 · 需要登录。输出 `Item`。MCP 工具 `bilibili_draft_get`。

```
catbus bilibili draft get <id>
```

- `id`：草稿 ID（article publish 返回的 id）

### draft delete

删专栏草稿。**危险操作，需 `-y`** · 需要登录。输出 `{id}`。MCP 工具 `bilibili_draft_delete`。

```
catbus bilibili draft delete <id>
```

- `id`：草稿 ID（article publish 返回的 id）
