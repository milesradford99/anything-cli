import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { generateSkill, SKILL_DIR } from '../../src/agent/skills.js'

// fork（anything-cli）：守住 fork 与上游的接缝。
//   - 生成的技能与注册表一致（上游新增命令后运行 npm run gen:skills）；
//   - 合并上游后，dispatch.ts 里的钩子还在（冲突时容易被整段丢掉）。

const ROOT = join(import.meta.dirname, '../..')

describe('fork 接缝', () => {
  it(`${SKILL_DIR} 是最新的（不是的话运行 npm run gen:skills）`, async () => {
    for (const [rel, content] of generateSkill()) {
      const file = await readFile(join(ROOT, SKILL_DIR, rel), 'utf8').catch(() => null)
      expect(file, rel).toBe(content)
    }
  })

  it('dispatch.ts 里的 guard 钩子还在（见 docs/fork/README.md）', async () => {
    const src = await readFile(join(ROOT, 'src/cli/dispatch.ts'), 'utf8')
    const body = /async function runPlatform\([\s\S]*?\n}\n/.exec(src)![0]
    expect(src).toMatch(/^import \* as guard from '\.\.\/agent\/guard\.js'/m)
    // before 在加载 handler 之前、--dry-run 和确认之后
    expect(body.indexOf('guard.before(p, command, log)')).toBeGreaterThan(body.indexOf("g['dry-run']"))
    expect(body.indexOf('guard.before(p, command, log)')).toBeLessThan(body.indexOf('command.handler!()'))
    expect(body).toMatch(/catch \(err\) \{\n\s+await guard\.after\(p, command, err\)[^\n]*\n\s+throw err\n\s+\} finally \{/)
    expect([...src.matchAll(/fork（anything-cli）/g)].length).toBe(5)
  })

  it('账号代理的钩子在 dispatch.ts 和 exec.ts 里都在：--proxy 之外，账号代理覆盖平台 / 全局代理', async () => {
    for (const [file, call] of [
      ['src/cli/dispatch.ts', 'applyAccountProxy(await resolveNetwork(p, g.proxy), p, identity.account, g.proxy)'],
      ['src/cli/exec.ts', 'applyAccountProxy(await resolveNetwork(platform.id, undefined), platform.id, identity.account, undefined)'],
    ] as const) {
      const src = await readFile(join(ROOT, file), 'utf8')
      expect(src, file).toMatch(/^import \{ applyAccountProxy \} from '\.\.\/agent\/proxy\.js'/m)
      expect(src, file).toContain(call)
    }
  })

  it('main.ts 在运行前后同步登录态保险库', async () => {
    const src = await readFile(join(ROOT, 'src/cli/main.ts'), 'utf8')
    const pull = src.indexOf("vault.hook('pull'")
    const run = src.indexOf('await run(process.argv.slice(2))')
    const push = src.indexOf("vault.hook('push'")
    expect(pull).toBeGreaterThan(0)
    expect(pull).toBeLessThan(run)
    expect(push).toBeGreaterThan(run)
  })

  it('package.json 带着 catbus-agent 入口', async () => {
    const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))
    expect(pkg.bin['catbus-agent']).toBe('dist/agent/main.js')
    expect(pkg.bin.catbus).toBe('dist/cli/main.js')
  })
})
