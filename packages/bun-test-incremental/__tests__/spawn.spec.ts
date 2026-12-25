import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createSpawnClassifier } from '../src/spawn'

const roots: string[] = []
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

function makeDir(files: Record<string, string>) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'spawn-classifier-')))
  roots.push(root)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return root
}

function setup(files: Record<string, string>) {
  const repoRoot = makeDir(files)
  const outside = makeDir({})
  const recorded: string[] = []
  const trees: string[] = []
  const { classify } = createSpawnClassifier({
    repoRoot,
    recordFile: (path) => recorded.push(path),
    recordModules: (graph) => recorded.push(...graph.files),
    recordTree: (path) => trees.push(path),
  })
  return { repoRoot, outside, recorded, trees, classify }
}

describe('spawn classifier', () => {
  test('a program that reads a relative repo file in a repo cwd is uncacheable', () => {
    const { repoRoot, classify } = setup({ 'package.json': '{}' })
    expect(classify([['cat', 'package.json'], { cwd: repoRoot }]).uncacheable).toBe(true)
  })

  test('an unknown interpreter running a repo file is uncacheable', () => {
    const { repoRoot, classify } = setup({ 'check.py': 'print(1)' })
    expect(classify([['python', 'check.py'], { cwd: repoRoot }]).uncacheable).toBe(true)
  })

  test('an unknown program with only flags in a repo cwd is uncacheable', () => {
    const { repoRoot, classify } = setup({})
    expect(classify([['jq', '.x'], { cwd: repoRoot }]).uncacheable).toBe(true)
  })

  test('a filesystem-free program is cacheable in a repo cwd', () => {
    const { repoRoot, classify } = setup({})
    expect(classify([['echo', 'hi'], { cwd: repoRoot }]).uncacheable).toBe(false)
  })

  test('an unknown program outside the repo naming no repo path is cacheable', () => {
    const { outside, classify } = setup({})
    expect(classify([['git', 'init'], { cwd: outside }]).uncacheable).toBe(false)
    expect(classify([['cat', 'notes.txt'], { cwd: outside }]).uncacheable).toBe(false)
  })

  test('an unknown program outside the repo naming a repo path is uncacheable', () => {
    const { repoRoot, outside, classify } = setup({ 'data.json': '{}' })
    expect(classify([['cat', join(repoRoot, 'data.json')], { cwd: outside }]).uncacheable).toBe(
      true,
    )
  })

  test('a bun script with a traceable graph is cacheable and records its files', () => {
    const { repoRoot, recorded, classify } = setup({
      'main.ts': "import { value } from './dep'\nconsole.log(value)",
      'dep.ts': 'export const value = 1',
    })
    const verdict = classify([['bun', 'main.ts'], { cwd: repoRoot }])
    expect(verdict.uncacheable).toBe(false)
    expect(recorded.sort()).toEqual([join(repoRoot, 'dep.ts'), join(repoRoot, 'main.ts')])
  })

  test('a bundle outside the repo is keyed on the source it names', () => {
    const { repoRoot, outside, recorded, classify } = setup({
      'main.ts': "import { value } from './dep'\nconsole.log(value)",
      'dep.ts': 'export const value = 1',
    })
    const argv = ['bun', join(outside, 'main.js'), join(repoRoot, 'main.ts')]
    expect(classify([argv, { cwd: repoRoot }]).uncacheable).toBe(false)
    expect(recorded.sort()).toEqual([join(repoRoot, 'dep.ts'), join(repoRoot, 'main.ts')])
  })

  test('every script a bun command names is traced, and one untraceable script is enough to refuse', () => {
    const { repoRoot, recorded, classify } = setup({
      'build.ts': 'console.log(process.argv)',
      'main.ts': "import { value } from './dep'\nconsole.log(value)",
      'dep.ts': 'export const value = 1',
    })
    const run = (...scripts: string[]) =>
      classify([['bun', ...scripts], { cwd: repoRoot }]).uncacheable
    expect(run('build.ts', 'main.ts')).toBe(false)
    expect(recorded.sort()).toEqual(
      ['build.ts', 'dep.ts', 'main.ts'].map((path) => join(repoRoot, path)),
    )
    expect(run('build.ts', 'missing.ts')).toBe(true)
  })

  test('a bun script started through setsid or nohup is classified by the script', () => {
    const { repoRoot, recorded, classify } = setup({
      'main.ts': "import { value } from './dep'\nconsole.log(value)",
      'dep.ts': 'export const value = 1',
    })
    expect(classify([['setsid', 'bun', 'main.ts'], { cwd: repoRoot }]).uncacheable).toBe(false)
    expect(
      classify([['nohup', 'setsid', '-w', 'bun', 'main.ts'], { cwd: repoRoot }]).uncacheable,
    ).toBe(false)
    expect(recorded).toContain(join(repoRoot, 'dep.ts'))
  })

  test('a wrapper keeps an unknown wrapped program uncacheable', () => {
    const { repoRoot, classify } = setup({ 'package.json': '{}' })
    expect(classify([['setsid', 'cat', 'package.json'], { cwd: repoRoot }]).uncacheable).toBe(true)
    expect(classify([['setsid'], { cwd: repoRoot }]).uncacheable).toBe(true)
  })

  test('mkfifo, pgrep and pkill read no repo input', () => {
    const { repoRoot, outside, classify } = setup({})
    expect(classify([['mkfifo', join(outside, 'gate')], { cwd: repoRoot }]).uncacheable).toBe(false)
    expect(classify([['pgrep', '-f', outside], { cwd: repoRoot }]).uncacheable).toBe(false)
    expect(classify([['pkill', '-9', '-f', outside], { cwd: repoRoot }]).uncacheable).toBe(false)
  })

  test('a bun script that cannot be read is uncacheable', () => {
    const { repoRoot, classify } = setup({})
    expect(classify([['bun', 'missing.ts'], { cwd: repoRoot }]).uncacheable).toBe(true)
  })

  test('bun without a script in a repo cwd is uncacheable', () => {
    const { repoRoot, classify } = setup({})
    expect(classify([['bun', 'test'], { cwd: repoRoot }]).uncacheable).toBe(true)
  })
})

const NICE_STEP =
  'if command -v nice >/dev/null 2>&1; then d=$((10 - $(nice 2>/dev/null || echo 0))); [ "$d" -gt 0 ] && exec nice -n "$d" "$@"; fi'
const OOM_STEP = '{ echo 800 > /proc/self/oom_score_adj; } 2>/dev/null'
const BOX_STEP =
  '{ b=/tmp/box/atlas-work/w-$$-0f0b91b9556a; mkdir "$b" && { echo 1 > "$b/memory.oom.group"; echo $$ > "$b/cgroup.procs"; }; } 2>/dev/null'
const prelude = (...steps: string[]) => [...steps, 'exec "$@"'].join('\n')

describe('spawn classifier: shell wrappers', () => {
  test('the workload prelude is classified by the command it execs', () => {
    const { repoRoot, outside, classify } = setup({ 'package.json': '{}' })
    const script = prelude(BOX_STEP, OOM_STEP, NICE_STEP)
    const run = (command: string[]) =>
      classify([['/bin/sh', '-c', script, 'sh', ...command], { cwd: repoRoot }]).uncacheable
    expect(run(['true'])).toBe(false)
    expect(run(['/bin/sh', '-c', 'sleep 30'])).toBe(false)
    expect(run(['git', '-C', outside, 'status'])).toBe(false)
    expect(run(['cat', 'package.json'])).toBe(true)
  })

  test('a prelude with any other step stays opaque', () => {
    const { repoRoot, classify } = setup({ 'package.json': '{}' })
    const script = prelude(NICE_STEP, 'cat package.json')
    expect(classify([['/bin/sh', '-c', script, 'sh', 'true'], { cwd: repoRoot }]).uncacheable).toBe(
      true,
    )
  })

  test('a script that does not end in an exec of its arguments stays opaque', () => {
    const { repoRoot, classify } = setup({})
    expect(
      classify([['/bin/sh', '-c', NICE_STEP, 'sh', 'true'], { cwd: repoRoot }]).uncacheable,
    ).toBe(true)
  })

  test('sh -c of plain words is classified by those words', () => {
    const { repoRoot, classify } = setup({ 'package.json': '{}' })
    expect(classify([['/bin/sh', '-c', 'sleep 30'], { cwd: repoRoot }]).uncacheable).toBe(false)
    expect(classify([['sh', '-c', 'cat package.json'], { cwd: repoRoot }]).uncacheable).toBe(true)
    expect(classify([['sh', '-c', 'sleep 1; cat x'], { cwd: repoRoot }]).uncacheable).toBe(true)
  })
})

describe('spawn classifier: the prisma cli', () => {
  const PROJECT = {
    'other/data.json': '{}',
    'db/prisma.config.ts': 'export default {}',
    'db/schema/user.prisma': 'model User {}',
    'db/migrations/app/0001/ops.json': '[]',
    'db/node_modules/prisma/cli.js': '',
  }

  test('reads every file of the project it runs in, and its listing', () => {
    const { repoRoot, recorded, trees, classify } = setup(PROJECT)
    const cwd = join(repoRoot, 'db')
    const verdict = classify([['bunx', 'prisma', 'db', 'sign', '--no-advance-ref'], { cwd }])
    expect(verdict.uncacheable).toBe(false)
    expect(trees).toEqual([cwd])
    expect(recorded.sort()).toEqual(
      ['migrations/app/0001/ops.json', 'prisma.config.ts', 'schema/user.prisma'].map((path) =>
        join(cwd, path),
      ),
    )
  })

  test('is recognised through bunx, bun x, bun run and its own binary', () => {
    const { repoRoot, classify } = setup(PROJECT)
    const cwd = join(repoRoot, 'db')
    for (const argv of [
      ['bunx', '--bun', 'prisma', 'db', 'verify', '--strict'],
      ['bun', 'x', 'prisma', 'db', 'verify'],
      ['bun', 'run', '--bun', 'prisma', 'db', 'migrate', '--to', 'db'],
      [join(cwd, 'node_modules/.bin/prisma'), 'db', 'verify'],
    ]) {
      expect(classify([argv, { cwd }]).uncacheable).toBe(false)
    }
  })

  test('stays uncacheable outside a prisma project or when it names a path beyond it', () => {
    const { repoRoot, classify } = setup(PROJECT)
    const cwd = join(repoRoot, 'db')
    expect(classify([['bunx', 'prisma', 'db', 'verify'], { cwd: repoRoot }]).uncacheable).toBe(true)
    expect(
      classify([['bunx', 'prisma', 'db', 'verify', '--config', '../other/data.json'], { cwd }])
        .uncacheable,
    ).toBe(true)
    expect(classify([['bun', 'run', 'migrate'], { cwd }]).uncacheable).toBe(true)
    expect(classify([['bunx', 'drizzle-kit', 'push'], { cwd }]).uncacheable).toBe(true)
  })
})

describe('spawn classifier: programs that read only what they name', () => {
  test('git -C runs in the named directory', () => {
    const { repoRoot, outside, classify } = setup({})
    const inRepo = { cwd: repoRoot }
    expect(classify([['git', '-C', outside, 'init', '-q'], inRepo]).uncacheable).toBe(false)
    expect(
      classify([['git', '-C', outside, '-c', 'core.quotepath=off', 'ls-files'], inRepo])
        .uncacheable,
    ).toBe(false)
    expect(classify([['git', '-C', repoRoot, 'status'], { cwd: outside }]).uncacheable).toBe(true)
    expect(classify([['git', 'status'], inRepo]).uncacheable).toBe(true)
  })

  test('ln, mkdir, touch and cp are uncacheable only when they name a repo path', () => {
    const { repoRoot, outside, classify } = setup({ 'data.json': '{}' })
    const inRepo = { cwd: repoRoot }
    const linked = join(outside, 'linked')
    expect(classify([['ln', '-s', join(outside, 'src'), linked], inRepo]).uncacheable).toBe(false)
    expect(classify([['cp', join(outside, 'a'), join(outside, 'b')], inRepo]).uncacheable).toBe(
      false,
    )
    expect(classify([['cp', 'data.json', linked], inRepo]).uncacheable).toBe(true)
    expect(classify([['mkdir', '-p'], inRepo]).uncacheable).toBe(true)
  })
})
