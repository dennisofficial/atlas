import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { PRELOAD_PATH } from '../index'

setDefaultTimeout(60_000)

const roots: string[] = []
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

class Fixture {
  readonly root = realpathSync(mkdtempSync(join(tmpdir(), 'bun-test-incremental-')))

  constructor(files: Record<string, string>) {
    roots.push(this.root)
    this.write({ 'package.json': '{ "name": "fx", "private": true, "workspaces": [] }', ...files })
  }

  write(files: Record<string, string>) {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(this.root, path)), { recursive: true })
      writeFileSync(join(this.root, path), content)
    }
  }

  run(mode: string, args: string[] = [], extraEnv: Record<string, string> = {}) {
    const summary = join(this.root, 'summary.json')
    const result = Bun.spawnSync(['bun', 'test', '--preload', PRELOAD_PATH, ...args], {
      cwd: this.root,
      env: {
        ...process.env,
        BUN_TEST_INCREMENTAL: mode,
        BUN_TEST_INCREMENTAL_REPO_ROOT: this.root,
        BUN_TEST_INCREMENTAL_CACHE_DIR: join(this.root, '.cache'),
        BUN_TEST_INCREMENTAL_SUMMARY: summary,
        ...extraEnv,
      },
    })
    const parsed = JSON.parse(readFileSync(summary, 'utf8'))
    return {
      exitCode: result.exitCode,
      executed: (parsed.executedFiles as string[]).sort(),
      failed: (parsed.failedFiles as string[]).sort(),
      recorded: parsed.recorded as number,
      reused: parsed.reused as number,
      output: result.stdout.toString() + result.stderr.toString(),
    }
  }
}

const spec = (name: string, expected: string) =>
  `import { expect, test } from 'bun:test'\nimport { ${name} } from '../src/${name}'\ntest('${name}', () => { expect(${name}).toBe(${expected}) })\n`

const abc = () =>
  new Fixture({
    'src/a.ts': 'export const a = 1',
    'src/b.ts': 'export const b = 1',
    'src/c.ts': 'export const c = 1',
    '__tests__/a.spec.ts': spec('a', '1'),
    '__tests__/b.spec.ts': spec('b', '2'),
    '__tests__/c.spec.ts': spec('c', '1'),
  })

const A = '__tests__/a.spec.ts'
const B = '__tests__/b.spec.ts'
const C = '__tests__/c.spec.ts'

describe('incremental pass cache', () => {
  test('caches passes but never a failure, and reruns only what an edit can affect', async () => {
    const fixture = abc()
    const cold = fixture.run('1')
    expect(cold.executed).toEqual([A, B, C])
    expect(cold.failed).toEqual([B])
    expect(cold.recorded).toBe(2)
    expect(cold.exitCode).not.toBe(0)

    fixture.write({ 'src/c.ts': 'export const c = 1\nexport const extra = 2' })
    const second = fixture.run('1')
    expect(second.executed).toEqual([B, C])
    expect(second.reused).toBe(1)

    fixture.write({ 'src/b.ts': 'export const b = 2' })
    const fixed = fixture.run('1')
    expect(fixed.executed).toEqual([B])
    expect(fixed.failed).toEqual([])
    expect(fixed.recorded).toBe(1)
    expect(fixed.exitCode).toBe(0)

    const idle = fixture.run('1')
    expect(idle.executed).toEqual([])
    expect(idle.reused).toBe(3)
    expect(idle.exitCode).toBe(0)
  })

  test('plan decides without running anything and exits 0', () => {
    const fixture = abc()
    fixture.write({ 'src/b.ts': 'export const b = 2' })
    fixture.run('1')
    fixture.write({ 'src/a.ts': 'export const a = 1\nexport const extra = 2' })
    const plan = fixture.run('plan')
    expect(plan.executed).toEqual([A])
    expect(plan.exitCode).toBe(0)
    expect(plan.output).not.toContain('(pass)')
    expect(fixture.run('1').executed).toEqual([A])
  })

  test('force runs everything and clear drops the cache first', () => {
    const fixture = abc()
    fixture.write({ 'src/b.ts': 'export const b = 2' })
    fixture.run('1')
    expect(fixture.run('force').executed).toEqual([A, B, C])
    expect(fixture.run('clear').executed).toEqual([A, B, C])
  })

  test('a transitive import change reruns the importing spec', () => {
    const fixture = new Fixture({
      'src/leaf.ts': 'export const leaf = 1',
      'src/mid.ts': "export { leaf } from './leaf'",
      '__tests__/deep.spec.ts':
        "import { expect, test } from 'bun:test'\nimport { leaf } from '../src/mid'\ntest('deep', () => { expect(leaf).toBe(1) })\n",
      '__tests__/other.spec.ts': "import { test } from 'bun:test'\ntest('other', () => {})\n",
    })
    fixture.run('1')
    fixture.write({ 'src/leaf.ts': 'export const leaf = 1\n// edit' })
    expect(fixture.run('1').executed).toEqual(['__tests__/deep.spec.ts'])
  })

  test('a runtime fs read and an env read are inputs', () => {
    const fixture = new Fixture({
      'data.txt': 'one',
      '__tests__/reader.spec.ts':
        "import { expect, test } from 'bun:test'\nimport { readFileSync } from 'node:fs'\ntest('reader', () => {\n  expect(readFileSync(`${import.meta.dir}/../data.txt`, 'utf8').length).toBeGreaterThan(0)\n  expect(process.env.FX_FLAG ?? '').toBeString()\n})\n",
    })
    fixture.run('1')
    expect(fixture.run('1').executed).toEqual([])
    fixture.write({ 'data.txt': 'two' })
    expect(fixture.run('1').executed).toEqual(['__tests__/reader.spec.ts'])
    expect(fixture.run('1').executed).toEqual([])
    process.env.FX_FLAG = 'on'
    try {
      expect(fixture.run('1').executed).toEqual(['__tests__/reader.spec.ts'])
    } finally {
      delete process.env.FX_FLAG
    }
  })

  test.each([
    ['scanSync', "[...new Bun.Glob('**/*.txt').scanSync({ cwd: `${import.meta.dir}/../data` })]"],
    ['scan', "await Array.fromAsync(new Bun.Glob('**/*.txt').scan(`${import.meta.dir}/../data`))"],
  ])('a file added under a Bun.Glob %s root reruns the scanning spec', (_, scan) => {
    const fixture = new Fixture({
      'data/deep/one.txt': 'one',
      '__tests__/glob.spec.ts': `import { expect, test } from 'bun:test'\ntest('glob', async () => { expect((${scan}).length).toBeGreaterThan(0) })\n`,
    })
    expect(fixture.run('1').recorded).toBe(1)
    expect(fixture.run('1').executed).toEqual([])
    fixture.write({ 'notes/other.txt': 'outside the scan root' })
    expect(fixture.run('1').executed).toEqual([])
    fixture.write({ 'data/deep/two.txt': 'two' })
    expect(fixture.run('1').executed).toEqual(['__tests__/glob.spec.ts'])
  })

  test('an env var a later preload sets per run does not invalidate a cached pass', () => {
    const fixture = new Fixture({
      'setup.ts': 'process.env.FX_RUN_DB = `db_${process.pid}`\n',
      '__tests__/db.spec.ts':
        "import { expect, test } from 'bun:test'\ntest('db', () => { expect(process.env.FX_RUN_DB).toStartWith('db_') })\n",
    })
    const preload = ['--preload', './setup.ts']
    expect(fixture.run('1', preload).recorded).toBe(1)
    expect(fixture.run('1', preload).executed).toEqual([])
  })

  test('the runner image version is not an input of a spec that enumerates env', () => {
    const fixture = new Fixture({
      '__tests__/spread.spec.ts':
        "import { expect, test } from 'bun:test'\ntest('spread', () => { expect(Object.keys({ ...process.env }).length).toBeGreaterThan(0) })\n",
    })
    fixture.run('1', [], { ImageVersion: '20261116.202' })
    expect(fixture.run('1', [], { ImageVersion: '20261122.9' }).executed).toEqual([])
  })

  test('an env rerun names the variable that appeared since the pass', () => {
    const fixture = new Fixture({
      '__tests__/spread.spec.ts':
        "import { expect, test } from 'bun:test'\ntest('spread', () => { expect(Object.keys({ ...process.env }).length).toBeGreaterThan(0) })\n",
    })
    fixture.run('1')
    const plan = fixture.run('plan', [], { FX_RUNNER_ONLY: '1' })
    expect(plan.output).toContain('changed: env (now set: FX_RUNNER_ONLY)')
  })

  test('a spec that starts a child process is never cached', () => {
    const fixture = new Fixture({
      '__tests__/spawn.spec.ts':
        "import { test } from 'bun:test'\nimport { spawnSync } from 'node:child_process'\ntest('spawn', () => { spawnSync('git', ['status'], { cwd: import.meta.dir }) })\n",
    })
    const cold = fixture.run('1')
    expect(cold.recorded).toBe(0)
    expect(fixture.run('1').executed).toEqual(['__tests__/spawn.spec.ts'])
  })

  test('an async failure after the test body is a failure and is not cached', () => {
    const fixture = new Fixture({
      '__tests__/late.spec.ts':
        "import { test } from 'bun:test'\ntest('late', () => {\n  setTimeout(() => { throw new Error('late') }, 1)\n  return new Promise((resolve) => setTimeout(resolve, 20))\n})\n",
    })
    const cold = fixture.run('1')
    expect(cold.exitCode).not.toBe(0)
    expect(cold.recorded).toBe(0)
  })

  test('a test-name filter runs part of a file so nothing is cached', () => {
    const fixture = abc()
    fixture.write({ 'src/b.ts': 'export const b = 2' })
    expect(fixture.run('1', ['-t', 'a']).recorded).toBe(0)
  })

  test('BUN_TEST_INCREMENTAL_PARTIAL marks the run partial so nothing is cached', () => {
    const fixture = abc()
    fixture.write({ 'src/b.ts': 'export const b = 2' })
    expect(fixture.run('1', [], { BUN_TEST_INCREMENTAL_PARTIAL: '1' }).recorded).toBe(0)
    expect(fixture.run('1').recorded).toBe(3)
  })

  test('a spec with an import that cannot be traced is never cached', () => {
    const fixture = new Fixture({
      'src/lazy.ts': "export const load = () => import('./broken')",
      'src/broken.ts': 'const = ;',
      '__tests__/lazy.spec.ts':
        "import { expect, test } from 'bun:test'\nimport { load } from '../src/lazy'\ntest('lazy', () => { expect(load).toBeFunction() })\n",
    })
    const cold = fixture.run('1')
    expect(cold.exitCode).toBe(0)
    expect(cold.recorded).toBe(0)
    expect(cold.output).toContain('could not trace imports of src/broken.ts')
    expect(fixture.run('1').executed).toEqual(['__tests__/lazy.spec.ts'])
  })

  test('an input edited during the run with its mtime preserved is not cached', () => {
    const fixture = new Fixture({
      'src/dep.ts': 'export const dep = 1',
      '__tests__/edit.spec.ts':
        "import { expect, test } from 'bun:test'\nimport { statSync, utimesSync, writeFileSync } from 'node:fs'\nimport { dep } from '../src/dep'\ntest('edit', () => {\n  const path = `${import.meta.dir}/../src/dep.ts`\n  const { atime, mtime } = statSync(path)\n  writeFileSync(path, 'export const dep = 2')\n  utimesSync(path, atime, mtime)\n  expect(dep).toBe(1)\n})\n",
    })
    const cold = fixture.run('1')
    expect(cold.exitCode).toBe(0)
    expect(cold.recorded).toBe(0)
    expect(cold.output).toContain('an input changed during the run')
  })

  test('it.each rows that are functions reach the test body untouched', () => {
    const fixture = new Fixture({
      '__tests__/each.spec.ts':
        "import { expect, it } from 'bun:test'\nclass First {}\nclass Second {}\nconst tagged = new Map<unknown, unknown[]>([[First, [First]], [Second, [Second]]])\nit.each([First, Second])('$name keeps its identity', (klass) => {\n  expect(tagged.get(klass)).toContain(klass)\n  expect([1, 2]).toContain(2)\n})\nit.each([[First, 1], [Second, 2]])('row %#', (klass, n) => {\n  expect(tagged.get(klass)).toContain(klass)\n  expect(n).toBeGreaterThan(0)\n})\n",
    })
    const cold = fixture.run('1')
    expect(cold.output).not.toContain('(fail)')
    expect(cold.exitCode).toBe(0)
    expect(cold.recorded).toBe(1)
  })

  test('an env var a spec sets after reading it does not invalidate its own cached pass', () => {
    const fixture = new Fixture({
      '__tests__/mutate.spec.ts':
        "import { expect, test } from 'bun:test'\ntest('mutate', () => {\n  expect(typeof (process.env.FX_COUNTER ?? '')).toBe('string')\n  process.env.FX_COUNTER = String(Math.random())\n})\n",
    })
    expect(fixture.run('1').recorded).toBe(1)
    const warm = fixture.run('1')
    expect(warm.executed).toEqual([])
    expect(warm.reused).toBe(1)
  })

  test('describe.skipIf and it.skipIf work with true and false conditions', () => {
    const fixture = new Fixture({
      '__tests__/skipif.spec.ts':
        "import { describe, expect, it } from 'bun:test'\nconst yes = process.argv.length > 0\nconst no = !yes\ndescribe.skipIf(no)('suite runs', () => {\n  it('inner runs', () => { expect([1, 2]).toContain(2) })\n  it.skipIf(yes)('inner skipped', () => { throw new Error('must not run') })\n  it.skipIf(no)('inner conditional runs', () => { expect(1).toBe(1) })\n})\ndescribe.skipIf(yes)('suite skipped', () => {\n  it('never', () => { throw new Error('must not run') })\n})\n",
    })
    const cold = fixture.run('1')
    expect(cold.output).not.toContain('(fail)')
    expect(cold.output).not.toContain('ScopeFunctions')
    expect(cold.exitCode).toBe(0)
    expect(cold.recorded).toBe(1)
  })

  test('is inert when BUN_TEST_INCREMENTAL is unset or 0', () => {
    const fixture = abc()
    const result = Bun.spawnSync(['bun', 'test', '--preload', PRELOAD_PATH], {
      cwd: fixture.root,
      env: { ...process.env, BUN_TEST_INCREMENTAL: '0' },
    })
    const output = result.stdout.toString() + result.stderr.toString()
    expect(output).not.toContain('[incremental]')
    expect(output).toContain('(pass) a')
  })
})
