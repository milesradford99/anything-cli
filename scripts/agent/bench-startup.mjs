#!/usr/bin/env node
// fork（anything-cli）：启动速度基准（沿用 enterprise-cli 的 p95 守护）。
// Agent 会高频地一条条调用 catbus，每次都是一个新进程，所以冷启动时间直接决定 Agent 的体验。
//
//   node scripts/agent/bench-startup.mjs [--runs 15] [--max-p95 400]
//
// 测的是编译后的 dist/（先 npm run build）。--max-p95 给出时，任何一项的 p95 超过它（毫秒）就以退出码 1 结束，可以接进 CI。

import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const { values } = parseArgs({ options: { runs: { type: 'string', default: '15' }, 'max-p95': { type: 'string' } } })
const runs = Number(values.runs)
const home = mkdtempSync(join(tmpdir(), 'catbus-bench-'))
const env = { ...process.env, CATBUS_HOME: home }

const cli = join(root, 'dist/cli/main.js')
const agent = join(root, 'dist/agent/main.js')

function time(args, input) {
  return new Promise((resolve, reject) => {
    const t = process.hrtime.bigint()
    const child = spawn(process.execPath, args, { env, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'] })
    child.stdout.resume()
    child.stderr.resume()
    if (input) child.stdin.end(input)
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve(Number(process.hrtime.bigint() - t) / 1e6) : reject(new Error(`${args.join(' ')} 退出码 ${code}`))))
  })
}

const mcpInput =
  [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'bench', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  ]
    .map((m) => JSON.stringify(m))
    .join('\n') + '\n'

const cases = [
  ['catbus version', [cli, 'version']],
  ['catbus 12306 station search --dry-run', [cli, '12306', 'station', 'search', '北京', '--dry-run']],
  ['catbus platforms', [cli, 'platforms']],
  ['catbus-agent tools --names', [agent, 'tools', '--names']],
  ['catbus-agent mcp (initialize + tools/list)', [agent, 'mcp'], mcpInput],
  ['catbus-agent mcp --tools full (initialize + tools/list)', [agent, 'mcp', '--tools', 'full'], mcpInput],
]

const pct = (xs, p) => xs[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)]
const rows = []
let failed = false
try {
  for (const [name, args, input] of cases) {
    await time(args, input) // 预热文件缓存
    const xs = []
    for (let i = 0; i < runs; i++) xs.push(await time(args, input))
    xs.sort((a, b) => a - b)
    const p95 = pct(xs, 95)
    const over = values['max-p95'] != null && p95 > Number(values['max-p95'])
    failed ||= over
    rows.push({ name, p50: Math.round(pct(xs, 50)), p95: Math.round(p95), min: Math.round(xs[0]), over })
  }
} finally {
  rmSync(home, { recursive: true, force: true })
}

const w = Math.max(...rows.map((r) => r.name.length))
process.stderr.write(`node ${process.version}，每项 ${runs} 次（毫秒）\n`)
for (const r of rows) process.stderr.write(`${r.name.padEnd(w)}  p50 ${String(r.p50).padStart(4)}  p95 ${String(r.p95).padStart(4)}  min ${String(r.min).padStart(4)}${r.over ? '  ✗ 超过 --max-p95' : ''}\n`)
process.stdout.write(JSON.stringify({ ok: !failed, node: process.version, runs, results: rows }) + '\n')
process.exit(failed ? 1 : 0)
