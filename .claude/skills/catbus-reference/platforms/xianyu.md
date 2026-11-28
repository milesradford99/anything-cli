# 闲鱼（xianyu）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/xianyu.md`。

别名：`goofish`、`xy`。{item} 在这里指「闲置商品」。默认端 `web`。限速：相邻调用至少间隔 2 秒。

- 只读（6）：`auth status`、`auth list`、`user get`、`item get`、`msg history`、`msg listen`
- 写入（4）：`auth use`、`item publish`、`msg send`、`media upload`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `xianyu_auth_status`。

```
catbus xianyu auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `xianyu_auth_list`。

```
catbus xianyu auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `xianyu_auth_use`。

```
catbus xianyu auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `xianyu_user_get`。

```
catbus xianyu user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

> 只支持 me；查询他人规划中

### item get

闲置商品详情。只读 · 需要登录。输出 `Item`。MCP 工具 `xianyu_item_get`。

```
catbus xianyu item get <item>
```

- `item`：闲置商品：ID 或 URL

### item publish

发布闲置商品。写操作 · 需要登录。输出 `Item`。MCP 工具 `xianyu_item_publish`。

```
catbus xianyu item publish
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--title` | string |  | 标题 |
| `--text` | string |  | 正文，@file 表示从文件读取 |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--visibility` | `public` | `public` | 可见范围 |
| `--price` | number |  | 商品价格（元） |
| `--shipping` | `free` \| `distance` \| `fixed` \| `none` | `free` | 运费：free 包邮、distance 按距离计费、fixed 一口价、none 无需邮寄 |
| `--postage` | number |  | 一口价运费（元），配合 --shipping fixed |
| `--pickup` | boolean |  | 支持自提 |
| `--original-price` | number |  | 原价（元），配合 --price |

### msg history

会话的消息记录。只读 · 需要登录 · 分页。输出 `Message[]`。MCP 工具 `xianyu_msg_history`。

```
catbus xianyu msg history <conversation>
```

- `conversation`：会话 ID

### msg send

发私信；--item 表示联系商品的卖家或客服。写操作 · 需要登录。输出 `Message`。MCP 工具 `xianyu_msg_send`。

```
catbus xianyu msg send [text]
```

- `text`（可选）：消息内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--to` | string |  | 收信用户 |
| `--conversation` | string |  | 会话 ID |
| `--item` | string |  | 商品：ID 或 URL |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--video` | string |  | 视频（路径或 URL） |

> --to 不带 --item 时按上游的默认商品建会话；--to 加 --item 就这件商品联系对方（卖家可以联系买家）

### msg listen

监听新消息。只读 · 需要登录 · 长连接（jsonl）。输出 `Message`。MCP 工具 `xianyu_msg_listen`。

```
catbus xianyu msg listen
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

### media upload

上传媒体。写操作 · 需要登录。输出 `Media`。MCP 工具 `xianyu_media_upload`。

```
catbus xianyu media upload <file>
```

- `file`：本地文件路径
