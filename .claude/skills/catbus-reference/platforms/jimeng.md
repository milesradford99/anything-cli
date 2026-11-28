# 即梦（jimeng）命令参数

> 由 `catbus-agent skills` 从注册表生成，不要手改。平台的用法和坑见 `.claude/skills/catbus/platforms/jimeng.md`。

别名：`dreamina`。{item} 在这里指「作品」。默认端 `web`。限速：相邻调用至少间隔 1 秒。

- 只读（2）：`auth status`、`auth list`
- 写入（1）：`auth use`

分页命令都接受 `--limit N`（自动翻页取满 N 条）、`--cursor <c>`（从上次的 page.cursor 继续）、`--all`，下面不再重复。

### auth status

在线校验登录态。只读 · 可免登录。输出 `AuthStatus`。MCP 工具 `jimeng_auth_status`。

```
catbus jimeng auth status
```

### auth list

本平台、本端的账号。只读 · 可免登录。输出 `Account[]`。MCP 工具 `jimeng_auth_list`。

```
catbus jimeng auth list
```

### auth use

切换当前账号。写操作 · 可免登录。输出 `Account`。MCP 工具 `jimeng_auth_use`。

```
catbus jimeng auth use <account>
```

- `account`：账号名
