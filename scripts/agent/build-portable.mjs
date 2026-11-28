#!/usr/bin/env node
// fork（anything-cli）：打免安装的便携包（用户不用装 Node）。
//
//   node scripts/agent/build-portable.mjs --target linux-x64 [--target darwin-arm64 ...] [--node 24.11.1] [--out .build/portable]
//
// 每个目标一个 catbus-<版本>-<目标>.tar.gz，解开后是：
//   bin/catbus、bin/catbus-agent（Windows 为 .cmd）   启动脚本
//   node/                                            官方 Node 运行时（校验 SHASUMS256）
//   lib/node_modules/catbus-cli/                     本仓库 npm pack 出的包，依赖按目标系统安装
//
// 为什么不是单文件二进制（enterprise-cli 用的 pkg / Node SEA）：catbus 依赖带原生模块的包（wreq-js 的 TLS 指纹、
// @napi-rs/canvas），还在运行时动态 import 平台 handler、读 static/ 下的签名 JS 和 onnx 模型。打成单文件要么不支持原生模块，
// 要么要把它们解到临时目录，得不偿失。便携包同样“解压即用”，原生依赖用各自官方的预编译包（AGENTS 7.2 的目标系统）。
//
// 联网：从 nodejs.org 下载 Node，从 npm 源安装依赖（含 @cv-cat/catbus-assets-* 两个模型包，约 115 MB）。
// WebUI 前端（catbus web）默认不打进去，加 --with-web 时先运行 npm run build:web。

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const { values } = parseArgs({
  options: {
    target: { type: 'string', multiple: true },
    node: { type: 'string', default: process.versions.node },
    out: { type: 'string', default: join(root, '.build/portable') },
    'with-web': { type: 'boolean' },
    'skip-build': { type: 'boolean' },
  },
})

/** 目标 → Node 官方发行包与 npm 的 os / cpu / libc。 */
const TARGETS = {
  'linux-x64': { os: 'linux', cpu: 'x64', node: 'linux-x64', ext: 'tar.xz' },
  'linux-arm64': { os: 'linux', cpu: 'arm64', node: 'linux-arm64', ext: 'tar.xz' },
  'linux-x64-musl': { os: 'linux', cpu: 'x64', libc: 'musl', node: 'linux-x64-musl', ext: 'tar.xz', unofficial: true },
  'linux-arm64-musl': { os: 'linux', cpu: 'arm64', libc: 'musl', node: 'linux-arm64-musl', ext: 'tar.xz', unofficial: true },
  'darwin-arm64': { os: 'darwin', cpu: 'arm64', node: 'darwin-arm64', ext: 'tar.gz' },
  'darwin-x64': { os: 'darwin', cpu: 'x64', node: 'darwin-x64', ext: 'tar.gz' },
  'win32-x64': { os: 'win32', cpu: 'x64', node: 'win-x64', ext: 'zip' },
  'win32-arm64': { os: 'win32', cpu: 'arm64', node: 'win-arm64', ext: 'zip' },
}

const targets = values.target?.length ? values.target : [`${process.platform}-${process.arch}`]
for (const t of targets) if (!TARGETS[t]) throw new Error(`未知的目标 ${t}，可选：${Object.keys(TARGETS).join('、')}`)

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], ...opts })
const log = (s) => process.stderr.write(`[portable] ${s}\n`)
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const cache = join(root, '.build/portable-cache')
mkdirSync(cache, { recursive: true })
mkdirSync(values.out, { recursive: true })

// 1. 打主包（不跑 prepack，自己控制要不要构建 WebUI）
if (!values['skip-build']) {
  run('npm', ['run', 'build'], { cwd: root })
  if (values['with-web']) run('npm', ['run', 'build:web'], { cwd: root })
}
const tgzName = execFileSync('npm', ['pack', '--ignore-scripts', '--silent', '--pack-destination', cache], { cwd: root, encoding: 'utf8' }).trim().split('\n').pop()
const tgz = join(cache, tgzName)
log(`主包 ${tgzName}`)

async function download(url, file) {
  if (existsSync(file)) return
  log(`下载 ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`下载失败 ${url}：HTTP ${res.status}`)
  writeFileSync(file, Buffer.from(await res.arrayBuffer()))
}

async function nodeRuntime(t, dest) {
  const v = values.node.replace(/^v/, '')
  const base = t.unofficial ? `https://unofficial-builds.nodejs.org/download/release/v${v}` : `https://nodejs.org/dist/v${v}`
  const name = `node-v${v}-${t.node}`
  const archive = join(cache, `${name}.${t.ext}`)
  await download(`${base}/${name}.${t.ext}`, archive)
  const sums = join(cache, `SHASUMS256-${v}${t.unofficial ? '-unofficial' : ''}.txt`)
  await download(`${base}/SHASUMS256.txt`, sums)
  const want = readFileSync(sums, 'utf8').split('\n').find((l) => l.endsWith(`  ${name}.${t.ext}`))?.split(/\s+/)[0]
  const got = createHash('sha256').update(readFileSync(archive)).digest('hex')
  if (!want || want !== got) throw new Error(`${name}.${t.ext} 的 sha256 不对：期望 ${want}，实际 ${got}`)
  const tmp = join(cache, `x-${name}`)
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp)
  if (t.ext === 'zip') run('unzip', ['-q', archive, '-d', tmp])
  else run('tar', ['-xf', archive, '-C', tmp])
  const src = join(tmp, name)
  mkdirSync(dest, { recursive: true })
  if (t.os === 'win32') cpSync(join(src, 'node.exe'), join(dest, 'node.exe'))
  else cpSync(join(src, 'bin', 'node'), join(dest, 'node'))
  for (const f of ['LICENSE']) if (existsSync(join(src, f))) cpSync(join(src, f), join(dest, f))
  rmSync(tmp, { recursive: true, force: true })
}

function launchers(t, binDir) {
  mkdirSync(binDir, { recursive: true })
  const entries = { catbus: 'dist/cli/main.js', 'catbus-agent': 'dist/agent/main.js' }
  for (const [name, entry] of Object.entries(entries)) {
    if (t.os === 'win32') {
      writeFileSync(join(binDir, `${name}.cmd`), `@echo off\r\n"%~dp0\\..\\node\\node.exe" "%~dp0\\..\\lib\\node_modules\\catbus-cli\\${entry.replaceAll('/', '\\')}" %*\r\n`)
    } else {
      const file = join(binDir, name)
      writeFileSync(
        file,
        `#!/bin/sh\n# catbus 便携包的启动脚本\nDIR=$(CDPATH= cd -- "$(dirname -- "$(readlink -f -- "$0" 2>/dev/null || echo "$0")")/.." && pwd)\nexec "$DIR/node/node" "$DIR/lib/node_modules/catbus-cli/${entry}" "$@"\n`,
      )
      chmodSync(file, 0o755)
    }
  }
}

// engines（AGENTS 7.1）：^22.22.2 || ^24.15.0 || >=26.0.0。只做粗略检查，免得打出跑不起来的包
{
  const [maj, min, pat] = values.node.replace(/^v/, '').split('.').map(Number)
  const okNode = (maj === 22 && (min > 22 || (min === 22 && pat >= 2))) || (maj === 24 && min >= 15) || maj >= 26
  if (!okNode) throw new Error(`Node ${values.node} 不满足 catbus 的 engines（${pkg.engines.node}）`)
}

const results = []
for (const id of targets) {
  const t = TARGETS[id]
  const name = `catbus-${pkg.version}-${id}`
  const stage = join(values.out, name)
  rmSync(stage, { recursive: true, force: true })
  log(`${id}：安装依赖`)
  const lib = join(stage, 'lib')
  mkdirSync(lib, { recursive: true })
  writeFileSync(join(lib, 'package.json'), JSON.stringify({ name: 'catbus-portable', private: true }) + '\n')
  const npmArgs = ['install', '--prefix', lib, '--omit=dev', '--no-audit', '--no-fund', '--no-package-lock', `--os=${t.os}`, `--cpu=${t.cpu}`]
  if (t.libc) npmArgs.push(`--libc=${t.libc}`)
  else if (t.os === 'linux') npmArgs.push('--libc=glibc')
  run('npm', [...npmArgs, tgz])
  // 依赖已经在 lib/node_modules 里；把 catbus-cli 自己的 node_modules 提到同一层（npm 已经扁平化，这里只检查）
  if (!existsSync(join(lib, 'node_modules', 'catbus-cli', 'dist', 'cli', 'main.js'))) throw new Error(`${id}：安装后找不到 catbus-cli`)
  rmSync(join(lib, 'package.json'))
  log(`${id}：Node v${values.node.replace(/^v/, '')}`)
  await nodeRuntime(t, join(stage, 'node'))
  launchers(t, join(stage, 'bin'))
  writeFileSync(
    join(stage, 'README.txt'),
    `catbus ${pkg.version}（${id}）便携包：不需要安装 Node。\n\n  bin/catbus --help\n  bin/catbus-agent mcp      # MCP 服务（stdio）\n\n把 bin/ 加进 PATH 即可。登录态仍在 ~/.catbus（可用 CATBUS_HOME 覆盖）。\n`,
  )
  const archive = join(values.out, `${name}.tar.gz`)
  run('tar', ['-czf', archive, '-C', values.out, name])
  const sha = createHash('sha256').update(readFileSync(archive)).digest('hex')
  results.push({ target: id, file: archive, sha256: sha })
  log(`${id}：${archive}`)
}
writeFileSync(join(values.out, 'SHA256SUMS'), results.map((r) => `${r.sha256}  ${r.file.split('/').pop()}`).join('\n') + '\n')
process.stdout.write(JSON.stringify({ ok: true, version: pkg.version, node: values.node, results, staged: readdirSync(values.out) }) + '\n')
