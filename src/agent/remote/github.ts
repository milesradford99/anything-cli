import { execFile } from 'node:child_process'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { connect as tlsConnect } from 'node:tls'
import { RemoteError } from './task.js'

// fork（anything-cli）：GitHub REST 的最小客户端，只给远程任务总线用。
//
// 不走 core/http（wreq-js）：那是给平台请求用的，带浏览器 TLS 指纹，并且按 AGENTS 5.5 不读 HTTPS_PROXY。
// 总线是基础设施，要在云端沙箱里经出口代理访问 api.github.com，所以这里用 node:https，
// 有 CATBUS_REMOTE_PROXY 或 HTTPS_PROXY 时走 CONNECT 隧道（证书由 NODE_EXTRA_CA_CERTS 等系统设置负责）。
//
// GET 带 ETag 缓存：轮询时没变化的响应是 304，不占 GitHub 的 API 额度。

export interface HttpResponse {
  status: number
  headers: Record<string, string>
  body: string
}

export interface HttpRequest {
  method: string
  url: string
  headers: Record<string, string>
  body?: string
}

export type Transport = (req: HttpRequest) => Promise<HttpResponse>

const API = 'https://api.github.com'
const TIMEOUT_MS = 30_000

function proxyUrl(): URL | null {
  const raw = process.env.CATBUS_REMOTE_PROXY ?? process.env.HTTPS_PROXY ?? process.env.https_proxy
  if (!raw) return null
  try {
    return new URL(raw)
  } catch {
    return null
  }
}

function collect(res: import('node:http').IncomingMessage): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    res.on('data', (b: Buffer) => chunks.push(b))
    res.on('error', reject)
    res.on('end', () => {
      const headers: Record<string, string> = {}
      for (const [k, v] of Object.entries(res.headers)) if (v != null) headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : v
      resolve({ status: res.statusCode ?? 0, headers, body: Buffer.concat(chunks).toString('utf8') })
    })
  })
}

/** 默认的传输：node:https，按需经 HTTP CONNECT 代理。 */
export const nodeTransport: Transport = (req) =>
  new Promise((resolve, reject) => {
    const url = new URL(req.url)
    const proxy = proxyUrl()
    const fail = (e: Error) => reject(new RemoteError('NETWORK', `连不上 GitHub：${e.message}`))
    const send = (socket?: import('node:net').Socket) => {
      const r = httpsRequest(
        {
          hostname: url.hostname,
          port: url.port || 443,
          path: url.pathname + url.search,
          method: req.method,
          headers: req.headers,
          timeout: TIMEOUT_MS,
          ...(socket ? { createConnection: () => tlsConnect({ socket, servername: url.hostname }) } : {}),
        },
        (res) => collect(res).then(resolve, fail),
      )
      r.on('timeout', () => r.destroy(new Error('超时')))
      r.on('error', fail)
      if (req.body != null) r.write(req.body)
      r.end()
    }
    if (!proxy) return send()
    const auth = proxy.username ? { 'proxy-authorization': `Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString('base64')}` } : {}
    const c = httpRequest({ hostname: proxy.hostname, port: proxy.port || 80, method: 'CONNECT', path: `${url.hostname}:${url.port || 443}`, headers: { host: `${url.hostname}:${url.port || 443}`, ...auth }, timeout: TIMEOUT_MS })
    c.on('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy()
        return fail(new Error(`代理拒绝了连接（${res.statusCode}）`))
      }
      send(socket)
    })
    c.on('timeout', () => c.destroy(new Error('连接代理超时')))
    c.on('error', fail)
    c.end()
  })

/** token：CATBUS_REMOTE_TOKEN > GH_TOKEN > GITHUB_TOKEN > `gh auth token`。 */
export async function resolveToken(): Promise<string | null> {
  const env = process.env.CATBUS_REMOTE_TOKEN || process.env.GH_TOKEN || process.env.GITHUB_TOKEN
  if (env) return env
  return new Promise((resolve) => {
    execFile('gh', ['auth', 'token'], { timeout: 5000, windowsHide: true }, (err, stdout) => resolve(err ? null : stdout.trim() || null))
  })
}

export interface Issue {
  number: number
  html_url: string
  state: 'open' | 'closed'
  title: string
  body: string | null
  user: { login: string } | null
  labels: Array<{ name: string } | string>
}

export interface IssueComment {
  id: number
  body: string | null
  user: { login: string } | null
  created_at: string
}

export class GitHub {
  private etags = new Map<string, { etag: string; body: string }>()

  constructor(
    readonly owner: string,
    readonly repo: string,
    private token: string | null,
    private transport: Transport = nodeTransport,
  ) {}

  private async call(method: string, path: string, body?: unknown, accept = 'application/vnd.github+json'): Promise<unknown> {
    const url = path.startsWith('http') ? path : `${API}${path}`
    const headers: Record<string, string> = {
      accept,
      'user-agent': 'catbus-remote',
      'x-github-api-version': '2022-11-28',
    }
    if (this.token) headers.authorization = `Bearer ${this.token}`
    if (body !== undefined) headers['content-type'] = 'application/json'
    const cached = method === 'GET' ? this.etags.get(url) : undefined
    if (cached) headers['if-none-match'] = cached.etag
    const res = await this.transport({ method, url, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    let text = res.body
    if (res.status === 304 && cached) text = cached.body
    else if (res.status >= 400) {
      let message = text
      try {
        message = (JSON.parse(text) as { message?: string }).message ?? text
      } catch {}
      const repo = `${this.owner}/${this.repo}`
      if (res.status === 401) throw new RemoteError('AUTH_EXPIRED', `GitHub token 无效：${message}`, '检查 CATBUS_REMOTE_TOKEN')
      if (res.status === 403 && /rate limit/i.test(message)) throw new RemoteError('RISK_CONTROL', `GitHub API 限流：${message}`, '等一会儿再试', { kind: 'rate_limit' })
      if (res.status === 403 || res.status === 404) {
        throw new RemoteError('AUTH_REQUIRED', `访问不了总线仓库 ${repo}（${res.status}：${message}）`, `确认仓库存在，并且 token 对 ${repo} 有 Issues 读写、Contents 读写权限`)
      }
      throw new RemoteError('UPSTREAM', `GitHub 返回 ${res.status}：${message}`, null, { status: res.status, path })
    } else if (method === 'GET' && res.headers.etag) this.etags.set(url, { etag: res.headers.etag, body: text })
    if (accept.includes('raw')) return text
    return text ? JSON.parse(text) : null
  }

  private r(p: string) {
    return `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}${p}`
  }

  repoInfo() {
    return this.call('GET', this.r('')) as Promise<{ private: boolean; owner: { login: string }; full_name: string }>
  }

  ensureLabel(name: string, color: string, description: string) {
    return this.call('POST', this.r('/labels'), { name, color, description }).catch((e) => {
      if (e instanceof RemoteError && e.code === 'UPSTREAM' && (e.detail as { status?: number })?.status === 422) return null // 已存在
      throw e
    })
  }

  createIssue(title: string, body: string, labels: string[]) {
    return this.call('POST', this.r('/issues'), { title, body, labels }) as Promise<Issue>
  }

  getIssue(n: number) {
    return this.call('GET', this.r(`/issues/${n}`)) as Promise<Issue>
  }

  listIssues(query: Record<string, string>) {
    const q = new URLSearchParams({ per_page: '30', ...query })
    return this.call('GET', this.r(`/issues?${q}`)) as Promise<Issue[]>
  }

  listComments(n: number) {
    return this.call('GET', this.r(`/issues/${n}/comments?per_page=100`)) as Promise<IssueComment[]>
  }

  comment(n: number, body: string) {
    return this.call('POST', this.r(`/issues/${n}/comments`), { body }) as Promise<IssueComment>
  }

  updateIssue(n: number, patch: { labels?: string[]; state?: 'open' | 'closed'; state_reason?: 'completed' | 'not_planned' }) {
    return this.call('PATCH', this.r(`/issues/${n}`), patch) as Promise<Issue>
  }

  /** 新建文件（大结果）。路径已存在时报错，不覆盖。 */
  putFile(path: string, content: string, message: string) {
    return this.call('PUT', this.r(`/contents/${path.split('/').map(encodeURIComponent).join('/')}`), { message, content: Buffer.from(content).toString('base64') })
  }

  getFileRaw(path: string) {
    return this.call('GET', this.r(`/contents/${path.split('/').map(encodeURIComponent).join('/')}`), undefined, 'application/vnd.github.raw+json') as Promise<string>
  }
}

export interface BusRef {
  owner: string
  repo: string
  target: string | null
}

/** `gh:<owner>/<repo>[#<target>]`；不给时取 CATBUS_REMOTE。 */
export function parseBus(spec: string | undefined): BusRef {
  const raw = spec || process.env.CATBUS_REMOTE
  if (!raw) throw new RemoteError('USAGE', '没有指定任务总线：用 --remote gh:<owner>/<repo>，或设置环境变量 CATBUS_REMOTE', 'docs/fork/remote.md')
  const m = /^gh:([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})(?:#([a-z0-9][a-z0-9_-]{0,31}))?$/.exec(raw.trim())
  if (!m) throw new RemoteError('USAGE', `任务总线的写法不对：${raw}`, '写成 gh:<owner>/<repo> 或 gh:<owner>/<repo>#<target>')
  return { owner: m[1]!, repo: m[2]!, target: m[3] ?? process.env.CATBUS_REMOTE_TARGET ?? null }
}
