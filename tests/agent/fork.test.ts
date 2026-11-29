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
    expect([...src.matchAll(/fork（anything-cli）/g)].length).toBe(3)
  })

  it('cli/main.ts 里的 --remote 钩子还在（见 docs/fork/remote.md）', async () => {
    const src = await readFile(join(ROOT, 'src/cli/main.ts'), 'utf8')
    expect(src).toMatch(/const code = forkRemote \? await \(await import\('\.\.\/agent\/remote\/client\.js'\)\)\.runRemote\(forkArgs\) : await run\(forkArgs\)/)
    expect([...src.matchAll(/fork（anything-cli）/g)].length).toBe(1)
  })

  it('package.json 带着 catbus-agent 入口', async () => {
    const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'))
    expect(pkg.bin['catbus-agent']).toBe('dist/agent/main.js')
    expect(pkg.bin.catbus).toBe('dist/cli/main.js')
  })
})
