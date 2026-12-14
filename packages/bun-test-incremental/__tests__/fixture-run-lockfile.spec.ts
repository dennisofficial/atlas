import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { Fixture } from './fixture-support'

setDefaultTimeout(60_000)

const OWN = '__tests__/own.spec.ts'
const FOREIGN = '__tests__/foreign.spec.ts'

const lockfile = (params: { linksOther: boolean }) =>
  JSON.stringify({
    lockfileVersion: 3,
    workspaces: {
      '': { name: 'fx', dependencies: params.linksOther ? { other: 'workspace:*' } : {} },
      'libs/other': { name: 'other' },
    },
    packages: params.linksOther ? { other: ['other@workspace:libs/other'] } : {},
  })

const workspaceFixture = (params: { linksOther: boolean }) =>
  new Fixture({
    'package.json': '{ "name": "fx", "private": true, "workspaces": ["libs/*"] }',
    'bun.lock': lockfile(params),
    'libs/other/package.json': '{ "name": "other" }',
    'libs/other/x.ts': 'export const x = 1',
    'src/a.ts': 'export const a = 1',
    [OWN]: `import { expect, test } from 'bun:test'\nimport { a } from '../src/a'\ntest('a', () => { expect(a).toBe(1) })\n`,
    [FOREIGN]: `import { expect, test } from 'bun:test'\nimport { x } from '../libs/other/x'\ntest('x', () => { expect(x).toBe(1) })\n`,
  })

describe('inputs outside the lockfile closure', () => {
  test('a spec that imports a workspace outside the closure is never cached', () => {
    const fixture = workspaceFixture({ linksOther: false })
    const cold = fixture.run('1')
    expect(cold.exitCode).toBe(0)
    expect(cold.recorded).toBe(1)
    expect(cold.output).toContain(
      `not caching ${FOREIGN}: read libs/other/x.ts, which libs/other owns outside the project's lockfile closure`,
    )
    const warm = fixture.run('1')
    expect(warm.executed).toEqual([FOREIGN])
    expect(warm.reused).toBe(1)
  })

  test('a spec that imports a linked workspace is cached', () => {
    const fixture = workspaceFixture({ linksOther: true })
    expect(fixture.run('1').recorded).toBe(2)
    const warm = fixture.run('1')
    expect(warm.executed).toEqual([])
    expect(warm.reused).toBe(2)
  })
})
