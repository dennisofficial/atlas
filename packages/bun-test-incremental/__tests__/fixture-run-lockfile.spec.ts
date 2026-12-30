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

  test('reuses a foreign fixture until its content or directory listing changes', () => {
    const fixture = workspaceFixture({ linksOther: false })
    fixture.write({
      'libs/other/data/one.json': '1',
      [OWN]: `import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
const names = readdirSync('libs/other/data')
test('fixture', () => {
  expect(names).toContain('one.json')
  expect(JSON.parse(readFileSync('libs/other/data/one.json', 'utf8'))).toBeGreaterThan(0)
})`,
    })
    const run = () => fixture.run('1', [OWN])
    expect(run().recorded).toBe(1)
    expect(run().reused).toBe(1)
    fixture.write({ 'libs/other/data/one.json': '2' })
    expect(run().executed).toEqual([OWN])
    expect(run().reused).toBe(1)
    fixture.write({ 'libs/other/data/two.json': '3' })
    expect(run().executed).toEqual([OWN])
  })

  test.each([
    ['module', {}],
    [
      'barrel',
      {
        'libs/other/package.json': '{ "name": "other", "sideEffects": false }',
        'libs/other/x.ts': "export { x } from '../../src/own-x'",
        'src/own-x.ts': 'export const x = 1',
      },
    ],
  ])('a child script importing a foreign %s prevents reuse', (_, files) => {
    const fixture = workspaceFixture({ linksOther: false })
    fixture.write({
      ...files,
      'src/child.ts': `import { x } from '../libs/other/x'
console.log(x)`,
      [OWN]: `import { expect, test } from 'bun:test'
test('child', () => {
  const child = Bun.spawnSync(['bun', 'src/child.ts'])
  expect(child.stdout.toString().trim()).toBe('1')
})`,
    })
    const run = () => fixture.run('1', [OWN])
    const cold = run()
    expect(cold.exitCode).toBe(0)
    expect(cold.output).toContain(`not caching ${OWN}: read libs/other/x.ts`)
    expect(run().executed).toEqual([OWN])
  })

  test('a spec that imports a linked workspace is cached', () => {
    const fixture = workspaceFixture({ linksOther: true })
    expect(fixture.run('1').recorded).toBe(2)
    const warm = fixture.run('1')
    expect(warm.executed).toEqual([])
    expect(warm.reused).toBe(2)
  })
})

describe('the own manifest of a workspace project', () => {
  const READS_OWN = 'libs/other/__tests__/reads-own.spec.ts'
  const PLAIN = 'libs/other/__tests__/plain.spec.ts'
  const ownManifest = (check: string) =>
    JSON.stringify({ name: 'other', scripts: { test: 'bun test', check } })

  test('a script edit the test script does not reach reruns only the spec that read it', () => {
    const fixture = workspaceFixture({ linksOther: false })
    fixture.write({
      'libs/other/package.json': ownManifest('node --check a.js'),
      [READS_OWN]: `import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
test('check script', () => {
  expect(JSON.parse(readFileSync('package.json', 'utf8')).scripts.check).toContain('--check')
})`,
      [PLAIN]: `import { expect, test } from 'bun:test'\nimport { x } from '../x'\ntest('x', () => { expect(x).toBe(1) })\n`,
    })
    const run = () => fixture.runIn({ project: 'libs/other', mode: '1' })
    expect(run().recorded).toBe(2)
    expect(run().reused).toBe(2)
    fixture.write({ 'libs/other/package.json': ownManifest('node --check a.js b.js') })
    const after = run()
    expect(after.executed).toEqual([READS_OWN])
    expect(after.reused).toBe(1)
  })
})

describe('the root manifest of a workspace project', () => {
  const READS_ROOT = 'libs/other/__tests__/reads-root.spec.ts'
  const PLAIN = 'libs/other/__tests__/plain.spec.ts'
  const rootManifest = (lint: string) =>
    JSON.stringify({ name: 'fx', private: true, workspaces: ['libs/*'], scripts: { lint } })

  test('a root scripts change reruns only the spec that read the root manifest', () => {
    const fixture = workspaceFixture({ linksOther: false })
    fixture.write({
      'package.json': rootManifest('biome ci .'),
      [READS_ROOT]: `import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
test('lint script', () => {
  expect(JSON.parse(readFileSync('../../package.json', 'utf8')).scripts.lint).toContain('biome')
})`,
      [PLAIN]: `import { expect, test } from 'bun:test'\nimport { x } from '../x'\ntest('x', () => { expect(x).toBe(1) })\n`,
    })
    const run = () => fixture.runIn({ project: 'libs/other', mode: '1' })
    expect(run().recorded).toBe(2)
    expect(run().reused).toBe(2)
    fixture.write({ 'package.json': rootManifest('biome ci . && bun check.ts') })
    const after = run()
    expect(after.executed).toEqual([READS_ROOT])
    expect(after.reused).toBe(1)
  })
})
