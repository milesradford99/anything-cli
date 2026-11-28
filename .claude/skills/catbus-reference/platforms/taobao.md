# 淘宝（taobao）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/taobao.md`。

别名：`tb`。{item} 在这里指「商品」。默认端 `web`。限速：相邻调用至少间隔 2 秒。

- 只读（5）：`auth status`、`auth list`、`user get`、`msg history`、`msg listen`
- 写入（3）：`auth use`、`msg send`、`media upload`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `taobao_auth_status`。

```
catbus taobao auth status
```

> 上游没有取当前用户的接口：换一次私信 token 校验，账号信息取自 cookie 里的 unb 和昵称

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `taobao_auth_list`。

```
catbus taobao auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `taobao_auth_use`。

```
catbus taobao auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `taobao_user_get`。

```
catbus taobao user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

> 参数只接受商品链接（淘宝 / 天猫商品页或 m.tb.cn 分享短链），返回这件商品的卖家；me 规划中

### msg history

会话的消息记录。只读 · 需要登录 · 分页。输出 `Message[]`。MCP 工具 `taobao_msg_history`。

```
catbus taobao msg history <conversation>
```

- `conversation`：会话 ID

### msg send

发私信；--item 表示联系商品的卖家或客服。写操作 · 需要登录。输出 `Message`。MCP 工具 `taobao_msg_send`。

```
catbus taobao msg send [text]
```

- `text`（可选）：消息内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--to` | string |  | 收信用户 |
| `--conversation` | string |  | 会话 ID |
| `--item` | string |  | 商品：ID 或 URL |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--video` | string |  | 视频（路径或 URL） |

> --item 联系商品卖家，--conversation 回复已有会话；不支持 --to（没有按用户发起会话的接口）

### msg listen

监听新消息。只读 · 需要登录 · 长连接（jsonl）。输出 `Message`。MCP 工具 `taobao_msg_listen`。

```
catbus taobao msg listen
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

### media upload

上传媒体。写操作 · 需要登录。输出 `Media`。MCP 工具 `taobao_media_upload`。

```
catbus taobao media upload <file>
```

- `file`：本地文件路径
