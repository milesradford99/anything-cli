# 京东（jd）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/jd.md`。

别名：`jingdong`。{item} 在这里指「商品 SKU」。默认端 `web`。限速：相邻调用至少间隔 2 秒。

- 只读（17）：`auth status`、`auth list`、`user get`、`user collects`、`item get`、`item search`、`item related`、`comment list`、`keyword suggest`、`keyword hot`、`msg list`、`msg history`、`msg listen`、`history list`、`order list`、`cart count`、`coupon list`
- 写入（2）：`auth use`、`msg send`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `jd_auth_status`。

```
catbus jd auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `jd_auth_list`。

```
catbus jd auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `jd_auth_use`。

```
catbus jd auth use <account>
```

- `account`：账号名

### user get

用户资料。只读 · 需要登录。输出 `User`。MCP 工具 `jd_user_get`。

```
catbus jd user get <user>
```

- `user`：用户：ID、主页 URL、用户名或 me

> 只支持 me

### user collects

用户收藏的商品 SKU。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `jd_user_collects`。

```
catbus jd user collects [user]
```

- `user`（可选，默认 `me`）：用户，省略时为 me

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--area` | string |  | 收货地区编码，例如 1_2800_55812_0；默认取 ipLoc-djd cookie |

### item get

商品 SKU详情。只读 · 需要登录。输出 `Item`。MCP 工具 `jd_item_get`。

```
catbus jd item get <item>
```

- `item`：商品 SKU：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--area` | string |  | 收货地区编码，例如 1_2800_55812_0；默认取 ipLoc-djd cookie |

### item search

搜索商品 SKU。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `jd_item_search`。

```
catbus jd item search <keyword>
```

- `keyword`：关键词

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--sort` | `general` \| `sales` \| `price_asc` \| `price_desc` \| `comments` |  | 排序 |
| `--area` | string |  | 收货地区编码，例如 1_2800_55812_0；默认取 ipLoc-djd cookie |

### item related

相关推荐。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `jd_item_related`。

```
catbus jd item related <item>
```

- `item`：商品 SKU：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--area` | string |  | 收货地区编码，例如 1_2800_55812_0；默认取 ipLoc-djd cookie |

> 用第一个相关搜索词的搜索结果

### comment list

评论列表，也用于商品评价。只读 · 需要登录 · 分页。输出 `Comment[]`。MCP 工具 `jd_comment_list`。

```
catbus jd comment list <item>
```

- `item`：商品 SKU：ID 或 URL

> 只有第一页；--limit N 在一次请求里取 N 条

### keyword suggest

搜索联想词。只读 · 需要登录。输出 `Keyword[]`。MCP 工具 `jd_keyword_suggest`。

```
catbus jd keyword suggest <prefix>
```

- `prefix`：输入的前缀

### keyword hot

热搜词。只读 · 需要登录。输出 `Keyword[]`。MCP 工具 `jd_keyword_hot`。

```
catbus jd keyword hot
```

### msg list

会话列表。只读 · 需要登录 · 分页。输出 `Conversation[]`。MCP 工具 `jd_msg_list`。

```
catbus jd msg list
```

### msg history

会话的消息记录。只读 · 需要登录 · 分页。输出 `Message[]`。MCP 工具 `jd_msg_history`。

```
catbus jd msg history <conversation>
```

- `conversation`：会话 ID

### msg send

发私信；--item 表示联系商品的卖家或客服。写操作 · 需要登录。输出 `Message`。MCP 工具 `jd_msg_send`。

```
catbus jd msg send [text]
```

- `text`（可选）：消息内容

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--to` | string |  | 收信用户 |
| `--conversation` | string |  | 会话 ID |
| `--item` | string |  | 商品：ID 或 URL |
| `--image` | string（可重复） |  | 图片（路径或 URL） |
| `--video` | string |  | 视频（路径或 URL） |
| `--order` | string |  | 订单号或订单详情页 URL：按订单咨询客服 |

### msg listen

监听新消息。只读 · 需要登录 · 长连接（jsonl）。输出 `Message`。MCP 工具 `jd_msg_listen`。

```
catbus jd msg listen
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--duration` | string |  | 运行时长，例如 600、10m、1h |

### history list

浏览历史。只读 · 需要登录 · 分页。输出 `Item[]`。MCP 工具 `jd_history_list`。

```
catbus jd history list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--area` | string |  | 收货地区编码，例如 1_2800_55812_0；默认取 ipLoc-djd cookie |

### order list

订单列表。只读 · 需要登录 · 分页。输出 `Order[]`。MCP 工具 `jd_order_list`。

```
catbus jd order list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--range` | string | `3m` | 时间范围：3m 近三个月、this_year 今年内、2025 等四位年份 |

### cart count

购物车商品数量。只读 · 需要登录。输出 `{count}`。MCP 工具 `jd_cart_count`。

```
catbus jd cart count
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--area` | string |  | 收货地区编码，例如 1_2800_55812_0；默认取 ipLoc-djd cookie |

### coupon list

商品可用的优惠券。只读 · 需要登录。输出 `Coupon[]`。MCP 工具 `jd_coupon_list`。

```
catbus jd coupon list <item>
```

- `item`：商品 SKU：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--area` | string |  | 收货地区编码，例如 1_2800_55812_0；默认取 ipLoc-djd cookie |
