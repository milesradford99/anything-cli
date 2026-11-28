# 猫眼演出（maoyan）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/maoyan.md`。

别名：无。{item} 在这里指「演出」。默认端 `web`。限速：相邻调用至少间隔 1 秒。

- 只读（6）：`auth status`、`auth list`、`item get`、`feed list`、`feed categories`、`poi search`
- 写入（1）：`auth use`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `maoyan_auth_status`。

```
catbus maoyan auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `maoyan_auth_list`。

```
catbus maoyan auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `maoyan_auth_use`。

```
catbus maoyan auth use <account>
```

- `account`：账号名

### item get

演出详情。只读 · 可免登录。输出 `Item`。MCP 工具 `maoyan_item_get`。

```
catbus maoyan item get <item>
```

- `item`：演出：ID 或 URL

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--tickets` | boolean |  | 同时查场次、票档、实售价、余票（需要登录） |

> 场次时间、场馆、票价档、售卖状态写在 text 里；--tickets 需要登录

### feed list

城市热门演出（在售 / 预售）。只读 · 可免登录 · 分页。输出 `Item[]`。MCP 工具 `maoyan_feed_list`。

```
catbus maoyan feed list
```

| 选项 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `--kind` | `recommend` | `recommend` | 流的种类 |
| `--category` | string |  | 分类 id，取值来自对应的 categories 命令 |
| `--city` | string | `北京` | 城市：城市名或演出城市 ID，取值见 poi search |

> 一次返回该城市的全部热门演出，没有分页；--category 在本地筛选

### feed categories

演出分类，即 feed list --category 的取值。只读 · 可免登录。输出 `Category[]`。MCP 工具 `maoyan_feed_categories`。

```
catbus maoyan feed categories
```

### poi search

搜索演出城市。只读 · 可免登录 · 分页。输出 `Poi[]`。MCP 工具 `maoyan_poi_search`。

```
catbus maoyan poi search <keyword>
```

- `keyword`：关键词

> 只搜演出城市（内置城市表），id 即 feed list --city 的取值
