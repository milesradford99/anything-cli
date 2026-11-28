import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'
import { packageJson } from '../core/paths.js'
import type { AgentTool } from './tools.js'

// fork（anything-cli）：MCP 服务端（stdio 传输，换行分隔的 JSON-RPC 2.0）。
//
// 只实现工具相关的那部分协议：initialize、ping、tools/list、tools/call、notifications/cancelled。
// 不引入 @modelcontextprotocol/sdk：协议这部分很小，自己写可以不动上游的 package-lock.json，同步上游时少一处冲突。
// stdout 只写协议消息；catbus 子进程的日志不会到这里（runner 捕获了子进程的 stdout / stderr）。

export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

const INSTRUCTIONS = [
  'catbus：用一套统一的命令读取和操作小红书、抖音、B 站、微博、快手、TikTok、X、YouTube、闲鱼、淘宝、京东、12306 等平台。',
  '先用 catbus_platforms 找命令，catbus_describe 查参数，catbus_run 运行；结果是统一的 JSON 信封。',
  '登录必须由用户在终端里完成（catbus <platform> auth login），工具不能代为扫码。',
  '遇到 RISK_CONTROL（风控）不要重试：平台会进入冷却期，把 hint 告诉用户。',
  '删除、撤回等危险操作要先征得用户同意，再带 yes=true。',
].join('\n')

interface Request {
  jsonrpc: '2.0'
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

type Response = { jsonrpc: '2.0'; id: string | number | null } & ({ result: unknown } | { error: { code: number; message: string; data?: unknown } })

export interface McpServerOptions {
  tools: AgentTool[]
  name?: string
  version?: string
  instructions?: string
}

export class McpServer {
  private readonly tools: Map<string, AgentTool>
  private readonly inflight = new Map<string | number, AbortController>()
  private readonly info: { name: string; version: string }
  private readonly instructions: string

  constructor(private readonly options: McpServerOptions) {
    this.tools = new Map(options.tools.map((t) => [t.name, t]))
    this.info = { name: options.name ?? 'catbus', version: options.version ?? safeVersion() }
    this.instructions = options.instructions ?? INSTRUCTIONS
  }

  /** 处理一条消息；通知（没有 id）返回 null。 */
  async handle(message: unknown): Promise<Response | null> {
    if (!message || typeof message !== 'object' || Array.isArray(message)) return rpcError(null, -32600, 'Invalid Request')
    const req = message as Request
    const isNotification = !('id' in req) || req.id === undefined
    if (typeof req.method !== 'string') return isNotification ? null : rpcError(req.id ?? null, -32600, 'Invalid Request')
    if (isNotification) {
      if (req.method === 'notifications/cancelled') {
        const id = req.params?.requestId as string | number | undefined
        if (id != null) this.inflight.get(id)?.abort()
      }
      return null
    }
    const id = req.id as string | number | null
    try {
      return { jsonrpc: '2.0', id, result: await this.dispatch(id, req.method, req.params ?? {}) }
    } catch (err) {
      if (err instanceof RpcError) return rpcError(id, err.code, err.message)
      return rpcError(id, -32603, err instanceof Error ? err.message : String(err))
    }
  }

  private async dispatch(id: string | number | null, method: string, params: Record<string, unknown>): Promise<unknown> {
    switch (method) {
      case 'initialize': {
        const asked = String(params.protocolVersion ?? '')
        return {
          protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: this.info,
          instructions: this.instructions,
        }
      }
      case 'ping':
        return {}
      case 'tools/list':
        return {
          tools: [...this.tools.values()].map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })),
        }
      case 'tools/call': {
        const name = String(params.name ?? '')
        const tool = this.tools.get(name)
        if (!tool) throw new RpcError(-32602, `Unknown tool: ${name}`)
        const args = (params.arguments ?? {}) as Record<string, unknown>
        if (typeof args !== 'object' || Array.isArray(args)) throw new RpcError(-32602, 'arguments must be an object')
        const controller = new AbortController()
        if (id != null) this.inflight.set(id, controller)
        try {
          return await tool.call(args, controller.signal)
        } catch (err) {
          // 工具自己的失败按 MCP 约定放在结果里（isError），让模型看得到
          return { content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }], isError: true }
        } finally {
          if (id != null) this.inflight.delete(id)
        }
      }
      case 'resources/list':
        return { resources: [] }
      case 'prompts/list':
        return { prompts: [] }
      default:
        throw new RpcError(-32601, `Method not found: ${method}`)
    }
  }

  /** 在一对流上运行（默认 stdin / stdout），直到输入结束。请求并发处理，ping 不会被长调用堵住。 */
  async serve(input: Readable = process.stdin, output: Writable = process.stdout): Promise<void> {
    const pending = new Set<Promise<void>>()
    const write = (msg: unknown) => output.write(JSON.stringify(msg) + '\n')
    const rl = createInterface({ input, crlfDelay: Infinity })
    for await (const line of rl) {
      if (!line.trim()) continue
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch {
        write(rpcError(null, -32700, 'Parse error'))
        continue
      }
      const messages = Array.isArray(parsed) ? parsed : [parsed]
      for (const m of messages) {
        const task = this.handle(m).then((res) => {
          if (res) write(res)
        })
        pending.add(task)
        void task.finally(() => pending.delete(task))
      }
    }
    await Promise.allSettled([...pending])
    for (const c of this.inflight.values()) c.abort()
  }
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message)
  }
}

function rpcError(id: string | number | null, code: number, message: string): Response {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

function safeVersion(): string {
  try {
    return packageJson().version
  } catch {
    return '0.0.0'
  }
}
