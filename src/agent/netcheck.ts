// fork（anything-cli）：出口自检 —— 平台看到的 IP 是谁的，TLS 指纹有没有被中途改写。
//
// 按 catbus 选代理的规则（--proxy > 账号代理 > 平台代理 > 全局代理）决定这次走哪个出口，然后：
//   1. ipinfo.io：出口 IP、国家、运营商。运营商像机房或代理服务商时给出警告；
//   2. tls.peet.ws：对方看到的 TLS 指纹（JA4）。catbus 模拟的是 Chrome，JA4 不像 Chrome 时
//      说明 TLS 在路上被重新签发了（企业网关、云端沙箱的出口网关、开了 MITM 的代理），签名还原的请求更容易被风控。
// 只读，不带任何平台的凭证。

import { resolveNetwork } from '../core/config.js'
import { HttpClient } from '../core/http.js'
import { accountProxy, redact } from './proxy.js'

// 常见机房、云厂商和代理服务商的 ASN 名称片段（ipinfo 的 org 字段，形如 "AS15169 Google LLC"）
const HOSTING = /amazon|aws|google|microsoft|azure|oracle|alibaba|aliyun|tencent|huawei cloud|digitalocean|linode|akamai|vultr|choopa|hetzner|ovh|leaseweb|contabo|cloudflare|fastly|m247|datacamp|cdn77|hostinger|hosting|server|data ?cent|cloud|vps|colo|psychz|quadranet|zenlayer|cogent|dmit|bandwagon|it7|racknerd/i

export interface NetCheck {
  proxy: string | null
  proxy_source: 'cli' | 'account' | 'platform' | 'global' | 'none'
  ip: string | null
  country: string | null
  region: string | null
  org: string | null
  ja4: string | null
  tls_intact: boolean | null
  warnings: string[]
}

export async function netCheck(opts: { platform?: string; account?: string | null; proxy?: string; expectCountry?: string }): Promise<NetCheck> {
  const platform = opts.platform ?? '_'
  const network = await resolveNetwork(platform, opts.proxy)
  let source: NetCheck['proxy_source'] = opts.proxy != null ? 'cli' : 'none'
  if (opts.proxy == null) {
    const acc = await accountProxy(platform, opts.account ?? null)
    if (acc !== undefined) {
      network.proxy = acc
      source = 'account'
    } else if (network.proxy != null) {
      const platformOnly = (await resolveNetwork('__none__', undefined)).proxy
      source = platformOnly === network.proxy ? 'global' : 'platform'
    }
  }
  const client = new HttpClient({ proxy: network.proxy, timeout: Math.min(network.timeout, 20), disableDefaultHeaders: false })
  const out: NetCheck = { proxy: network.proxy == null ? null : redact(network.proxy), proxy_source: source, ip: null, country: null, region: null, org: null, ja4: null, tls_intact: null, warnings: [] }

  try {
    const res = await client.request({ url: 'https://ipinfo.io/json', headers: [['Accept', 'application/json']] })
    const j = (await res.json()) as Record<string, string>
    out.ip = j.ip ?? null
    out.country = j.country ?? null
    out.region = [j.region, j.city].filter(Boolean).join(' ') || null
    out.org = j.org ?? null
  } catch (err) {
    out.warnings.push(`取不到出口 IP：${(err as Error).message}`)
  }
  try {
    const res = await client.request({ url: 'https://tls.peet.ws/api/clean', headers: [['Accept', 'application/json']] })
    const j = (await res.json()) as { ja4?: string }
    out.ja4 = j.ja4 ?? null
    // Chrome 的 JA4：TLS 1.3、带 SNI、15 或 16 个密码套件、HTTP/2
    out.tls_intact = out.ja4 == null ? null : /^t13d1[56]\d\dh2_/.test(out.ja4)
  } catch (err) {
    out.warnings.push(`取不到 TLS 指纹：${(err as Error).message}`)
  }

  if (out.org && HOSTING.test(out.org)) out.warnings.push(`出口 IP 属于「${out.org}」，像机房或代理节点，平台容易判为异常登录`)
  const expect = opts.expectCountry?.toUpperCase()
  if (expect && out.country && out.country !== expect) out.warnings.push(`出口 IP 在 ${out.country}，不在 ${expect}`)
  if (out.tls_intact === false) out.warnings.push(`对方看到的 TLS 指纹是 ${out.ja4}，不像 Chrome：TLS 在路上被重新签发了，指纹模拟不起作用`)
  return out
}
