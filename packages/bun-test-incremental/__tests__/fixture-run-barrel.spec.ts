import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { Fixture } from './fixture-support'

setDefaultTimeout(60_000)

const USES_A = '__tests__/uses-a.spec.ts'

const barrelFixture = (manifest: string) =>
  new Fixture({
    'lib/package.json': manifest,
    'lib/index.ts': "export * from './a'\nexport * from './b'",
    'lib/a.ts': 'export const a = 1',
    'lib/b.ts': 'export const b = 2',
    [USES_A]:
      "import { expect, test } from 'bun:test'\nimport { a } from '../lib'\ntest('a', () => { expect(a).toBe(1) })\n",
  })

describe('incremental runs through a barrel', () => {
  test('an edit to a module the spec never names keeps it cached in a side-effect-free package', () => {
    const fixture = barrelFixture('{ "name": "lib", "sideEffects": false }')
    expect(fixture.run('1').recorded).toBe(1)
    fixture.write({ 'lib/b.ts': 'export const b = 3' })
    const unrelated = fixture.run('1')
    expect(unrelated.executed).toEqual([])
    expect(unrelated.reused).toBe(1)
    fixture.write({ 'lib/a.ts': 'export const a = 2' })
    const named = fixture.run('1')
    expect(named.executed).toEqual([USES_A])
    expect(named.failed).toEqual([USES_A])
  })

  test('an edit to the barrel that leaves the named exports in place keeps the spec cached', () => {
    const fixture = barrelFixture('{ "name": "lib", "sideEffects": false }')
    expect(fixture.run('1').recorded).toBe(1)
    fixture.write({
      'lib/index.ts': "export * from './a'\nexport * from './b'\nexport * from './c'",
      'lib/c.ts': 'export const c = 3',
    })
    const added = fixture.run('1')
    expect(added.executed).toEqual([])
    expect(added.reused).toBe(1)
    fixture.write({ 'lib/index.ts': "export { c as a } from './c'\nexport * from './b'" })
    expect(fixture.run('plan').output).toContain('changed: x:lib/index.ts (1 imported name)')
    const moved = fixture.run('1')
    expect(moved.executed).toEqual([USES_A])
    expect(moved.failed).toEqual([USES_A])
  })

  test('an edit anywhere behind the barrel reruns the spec when the package may have side effects', () => {
    const fixture = barrelFixture('{ "name": "lib" }')
    expect(fixture.run('1').recorded).toBe(1)
    fixture.write({ 'lib/b.ts': 'export const b = 3' })
    expect(fixture.run('1').executed).toEqual([USES_A])
  })
})
