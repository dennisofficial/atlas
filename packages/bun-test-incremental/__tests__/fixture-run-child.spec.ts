import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { Fixture } from './fixture-support'

setDefaultTimeout(60_000)

const PRINTS = '__tests__/prints.spec.ts'
const PRINTS_A = [
  "import { expect, test } from 'bun:test'",
  "test('prints', () => {",
  "  const child = Bun.spawnSync(['bun', 'src/child.ts'])",
  "  expect(child.stdout.toString().trim()).toBe('1')",
  '})',
].join('\n')

const childFixture = (files: Record<string, string>) =>
  new Fixture({
    'src/child.ts': "import { a } from '../lib'\nconsole.log(a)",
    [PRINTS]: PRINTS_A,
    ...files,
  })

describe('incremental runs of a spec that spawns a repo script', () => {
  test('a type-only edit behind the script keeps the spec cached, an edit to its code does not', () => {
    const fixture = childFixture({ 'lib/index.ts': 'export const a: number = 1' })
    expect(fixture.run('1').recorded).toBe(1)
    fixture.write({ 'lib/index.ts': '/** The answer. */\nexport const a: number | string = 1' })
    const typed = fixture.run('1')
    expect(typed.executed).toEqual([])
    expect(typed.reused).toBe(1)
    fixture.write({ 'lib/index.ts': 'export const a: number | string = 2' })
    expect(fixture.run('plan').output).toContain('changed: j:lib/index.ts')
    const changed = fixture.run('1')
    expect(changed.executed).toEqual([PRINTS])
    expect(changed.failed).toEqual([PRINTS])
  })

  test('a barrel edit that leaves the names the script imports in place keeps the spec cached', () => {
    const fixture = childFixture({
      'lib/package.json': '{ "name": "lib", "sideEffects": false }',
      'lib/index.ts': "export * from './a'",
      'lib/a.ts': 'export const a = 1',
      'lib/c.ts': 'export const c = 3',
    })
    expect(fixture.run('1').recorded).toBe(1)
    fixture.write({ 'lib/index.ts': "export * from './a'\nexport * from './c'" })
    const added = fixture.run('1')
    expect(added.executed).toEqual([])
    expect(added.reused).toBe(1)
    fixture.write({ 'lib/index.ts': "export { c as a } from './c'" })
    expect(fixture.run('plan').output).toContain('changed: x:lib/index.ts (1 imported name)')
    const moved = fixture.run('1')
    expect(moved.executed).toEqual([PRINTS])
    expect(moved.failed).toEqual([PRINTS])
  })
})
