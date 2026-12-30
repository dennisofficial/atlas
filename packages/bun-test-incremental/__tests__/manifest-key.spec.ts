import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { computeGlobalKey } from '../src/global-key'

const roots: string[] = []
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

type Manifest = Record<string, unknown>

const ROOT: Manifest = {
  name: 'fx',
  version: '1.0.0',
  private: true,
  workspaces: ['apps/*', 'packages/*'],
  scripts: { lint: 'biome ci .' },
  overrides: { left: '1.0.0' },
  patchedDependencies: { 'ui@2.0.0': 'patches/ui@2.0.0.patch' },
  trustedDependencies: ['ui'],
  devDependencies: { turbo: '^2' },
}
const API: Manifest = {
  name: '@fx/api',
  scripts: { test: 'bun test' },
  dependencies: { '@fx/core': 'workspace:*' },
}
const API_WITH_BUNDLE = {
  ...API,
  scripts: {
    test: 'bun run bundle && bun test',
    bundle: 'bun run compile && bun bundle.ts',
    compile: 'tsc',
    check: 'node --check a.js',
  },
}
const CORE: Manifest = { name: '@fx/core', exports: { '.': './index.ts' }, scripts: { x: 'y' } }

const LOCK = {
  lockfileVersion: 3,
  workspaces: {
    '': { name: 'fx', devDependencies: { turbo: '^2' } },
    'apps/api': { name: '@fx/api', dependencies: { '@fx/core': 'workspace:*' } },
    'packages/core': { name: '@fx/core' },
  },
  packages: {
    turbo: ['turbo@2.0.0', '', {}, 'sha512-turbo'],
    '@fx/core': ['@fx/core@workspace:packages/core'],
  },
}

class Repo {
  readonly root = realpathSync(mkdtempSync(join(tmpdir(), 'manifest-key-')))

  constructor(params: { lock: boolean }) {
    roots.push(this.root)
    this.write({
      'package.json': JSON.stringify(ROOT),
      'apps/api/package.json': JSON.stringify(API),
      'packages/core/package.json': JSON.stringify(CORE),
      ...(params.lock ? { 'bun.lock': JSON.stringify(LOCK) } : {}),
    })
  }

  write(files: Record<string, string>) {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(this.root, path)), { recursive: true })
      writeFileSync(join(this.root, path), content)
    }
  }

  key(project: string) {
    return computeGlobalKey({
      repoRoot: this.root,
      projectRoot: join(this.root, project),
      pluginDir: '/nonexistent/plugin',
      globalInputs: [],
      env: [],
    }).key
  }

  keyChanges(params: { project: string; path: string; content: string }) {
    const before = this.key(params.project)
    this.write({ [params.path]: params.content })
    return this.key(params.project) !== before
  }
}

const WITH_AND_WITHOUT_LOCK = [
  { lock: true, label: 'with a modelled lockfile' },
  { lock: false, label: 'without a lockfile' },
]

describe.each(WITH_AND_WITHOUT_LOCK)('the global key of a project, $label', ({ lock }) => {
  test.each([
    ['root scripts', { ...ROOT, scripts: { lint: 'biome ci . && bun x.ts' } }],
    ['root version', { ...ROOT, version: '2.0.0' }],
    ['root metadata', { ...ROOT, description: 'x', license: 'MIT', repository: 'gh:x' }],
  ])('stays when only the %s change', (_, root) => {
    const repo = new Repo({ lock })
    const changed = repo.keyChanges({
      project: 'apps/api',
      path: 'package.json',
      content: JSON.stringify(root),
    })
    expect(changed).toBe(false)
  })

  test.each([
    ['workspaces', { ...ROOT, workspaces: ['apps/*', 'packages/*', 'tools/*'] }],
    ['overrides', { ...ROOT, overrides: { left: '1.1.0' } }],
    ['patchedDependencies', { ...ROOT, patchedDependencies: {} }],
    ['trustedDependencies', { ...ROOT, trustedDependencies: [] }],
    ['devDependencies', { ...ROOT, devDependencies: { turbo: '^3' } }],
    ['type', { ...ROOT, type: 'module' }],
  ])('changes when the root %s change', (_, root) => {
    const repo = new Repo({ lock })
    const changed = repo.keyChanges({
      project: 'apps/api',
      path: 'package.json',
      content: JSON.stringify(root),
    })
    expect(changed).toBe(true)
  })

  test('stays when a linked workspace changes only its scripts', () => {
    const repo = new Repo({ lock })
    const content = JSON.stringify({ ...CORE, scripts: { x: 'z' } })
    expect(
      repo.keyChanges({ project: 'apps/api', path: 'packages/core/package.json', content }),
    ).toBe(false)
  })

  test.each([
    ['exports', { ...CORE, exports: { '.': './src/index.ts' } }],
    ['sideEffects', { ...CORE, sideEffects: false }],
  ])('changes when a linked workspace changes its %s', (_, core) => {
    const repo = new Repo({ lock })
    const content = JSON.stringify(core)
    expect(
      repo.keyChanges({ project: 'apps/api', path: 'packages/core/package.json', content }),
    ).toBe(true)
  })

  test.each([
    ['test script, which sets the bun test flags', { test: 'bun test --timeout 30000' }],
    ['script that its test script runs', { bundle: 'bun other.ts' }],
    ['script that a script of its test script runs', { compile: 'tsc -b' }],
    ['hook of its test script', { pretest: 'bun seed.ts' }],
    ['hook of a script that its test script runs', { postbundle: 'bun x.ts' }],
  ])('changes when the project changes the %s', (_, edit) => {
    const repo = new Repo({ lock })
    repo.write({ 'apps/api/package.json': JSON.stringify(API_WITH_BUNDLE) })
    const scripts = { ...API_WITH_BUNDLE.scripts, ...edit }
    const content = JSON.stringify({ ...API_WITH_BUNDLE, scripts })
    expect(repo.keyChanges({ project: 'apps/api', path: 'apps/api/package.json', content })).toBe(
      true,
    )
  })

  test.each([
    ['edits a', { check: 'node --check a.js && node --check b.js' }],
    ['adds a', { release: 'bun release.ts' }],
  ])('stays when the project %s script that its test script does not run', (_, edit) => {
    const repo = new Repo({ lock })
    repo.write({ 'apps/api/package.json': JSON.stringify(API_WITH_BUNDLE) })
    const scripts = { ...API_WITH_BUNDLE.scripts, ...edit }
    const content = JSON.stringify({ ...API_WITH_BUNDLE, scripts })
    expect(repo.keyChanges({ project: 'apps/api', path: 'apps/api/package.json', content })).toBe(
      false,
    )
  })

  test('changes when a project without a test script changes any script', () => {
    const repo = new Repo({ lock })
    repo.write({ 'apps/api/package.json': JSON.stringify({ ...API, scripts: { check: 'a' } }) })
    const content = JSON.stringify({ ...API, scripts: { check: 'b' } })
    expect(repo.keyChanges({ project: 'apps/api', path: 'apps/api/package.json', content })).toBe(
      true,
    )
  })

  test('changes when the project changes a field of its own manifest beside the scripts', () => {
    const repo = new Repo({ lock })
    const content = JSON.stringify({ ...API, version: '2.0.0' })
    expect(repo.keyChanges({ project: 'apps/api', path: 'apps/api/package.json', content })).toBe(
      true,
    )
  })

  test('changes when the root project changes its own scripts', () => {
    const repo = new Repo({ lock })
    const content = JSON.stringify({ ...ROOT, scripts: { test: 'bun test --bail' } })
    expect(repo.keyChanges({ project: '.', path: 'package.json', content })).toBe(true)
  })

  test('hashes a root manifest that is not a JSON object whole', () => {
    const repo = new Repo({ lock })
    repo.write({ 'package.json': `${JSON.stringify(ROOT)}\n// a` })
    const changed = repo.keyChanges({
      project: 'apps/api',
      path: 'package.json',
      content: `${JSON.stringify(ROOT)}\n// b`,
    })
    expect(changed).toBe(true)
  })
})
