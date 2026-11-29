# 关于这个 fork

anything-cli fork 自 [cv-cat/catbus](https://github.com/cv-cat/catbus)，在外面加了一层给 AI Agent 用的能力：
MCP 服务（`catbus-agent mcp`）、风控冷却与限速、从注册表生成 Skills、启动基准、免装 Node 的便携包、
登录态保险库（临时环境里持久保存登录态）、按账号的代理、出口自检。

上游的代码基本不动（只有 `src/cli/` 下三个文件的十来行钩子和 `package.json` 3 行），方便同步上游。
用法、设计取舍和同步上游的步骤见 [docs/fork/README.md](docs/fork/README.md)。
