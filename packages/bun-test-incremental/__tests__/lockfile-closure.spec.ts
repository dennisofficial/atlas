import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { computeGlobalKey } from '../src/global-key'
import { lockfileClosure } from '../src/lockfile-closure'

type Lock = {
  workspaces: Record<string, Record<string, unknown>>
  packages: Record<string, unknown[]>
  [section: string]: unknown
}

const roots: string[] = []
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

function baseLock(): Lock {
  return {
    lockfileVersion: 3,
    workspaces: {
      '': { name: 'fx', devDependencies: { turbo: '^2' } },
      'apps/api': {
        name: '@fx/api',
        dependencies: { lib: '^1', '@fx/core': 'workspace:*' },
      },
      'apps/web': { name: '@fx/web', dependencies: { ui: '^2', lib: '^2' } },
      'packages/core': { name: '@fx/core', dependencies: { zod: '^4' } },
    },
    trustedDependencies: ['ui'],
    patchedDependencies: { 'ui@2.0.0': 'patches/ui@2.0.0.patch' },
    overrides: { left: '1.0.0' },
    packages: {
      turbo: ['turbo@2.0.0', '', {}, 'sha512-turbo'],
      '@fx/api': ['@fx/api@workspace:apps/api'],
      '@fx/web': ['@fx/web@workspace:apps/web'],
      '@fx/core': ['@fx/core@workspace:packages/core'],
      lib: ['lib@2.0.0', '', {}, 'sha512-lib2'],
      '@fx/api/lib': ['lib@1.0.0', '', {}, 'sha512-lib1'],
      ui: ['ui@2.0.0', '', { dependencies: { left: '^1' } }, 'sha512-ui'],
      left: ['left@1.0.0', '', {}, 'sha512-left'],
      zod: ['zod@4.0.0', '', { peerDependencies: { typescript: '*' } }, 'sha512-zod'],
      typescript: ['typescript@6.0.0', '', {}, 'sha512-ts'],
    },
  }
}

class Repo {
  readonly root = realpathSync(mkdtempSync(join(tmpdir(), 'lockfile-closure-')))

  constructor(lock: Lock) {
    roots.push(this.root)
    this.write({
      'package.json': '{ "name": "fx", "private": true, "workspaces": ["apps/*", "packages/*"] }',
      'apps/api/package.json': '{ "name": "@fx/api" }',
      'apps/web/package.json': '{ "name": "@fx/web" }',
      'packages/core/package.json': '{ "name": "@fx/core" }',
      'patches/ui@2.0.0.patch': 'patch v1',
    })
    this.writeLock(lock)
  }

  write(files: Record<string, string>) {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(this.root, path)), { recursive: true })
      writeFileSync(join(this.root, path), content)
    }
  }

  writeLock(lock: Lock) {
    this.write({
      'bun.lock': `${JSON.stringify(lock, null, 2).replace(/\n(\s*)([}\]])/g, ',\n$1$2')}\n`,
    })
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

  keyAfter(params: { project: string; change: () => void }) {
    const before = this.key(params.project)
    params.change()
    return { before, after: this.key(params.project) }
  }
}

describe('lockfileClosure', () => {
  test('reads a lockfile with trailing commas and walks the project, its linked workspaces and the root', () => {
    const repo = new Repo(baseLock())
    const closure = lockfileClosure({ repoRoot: repo.root, project: 'apps/api' })
    expect(closure?.manifests).toEqual([
      'apps/api/package.json',
      'package.json',
      'packages/core/package.json',
    ])
    expect(closure?.packages).toBe(5)
    expect(closure?.patches).toEqual([])
  })

  test('lists the patch of a package in the closure', () => {
    const repo = new Repo(baseLock())
    expect(lockfileClosure({ repoRoot: repo.root, project: 'apps/web' })?.patches).toEqual([
      'patches/ui@2.0.0.patch',
    ])
  })

  test('is undefined for a project that is no workspace, so the caller hashes the whole lockfile', () => {
    const repo = new Repo(baseLock())
    expect(lockfileClosure({ repoRoot: repo.root, project: 'tools/x' })).toBeUndefined()
  })

  test('is undefined for a lockfile version it does not model', () => {
    const repo = new Repo({ ...baseLock(), lockfileVersion: 4 })
    expect(lockfileClosure({ repoRoot: repo.root, project: 'apps/api' })).toBeUndefined()
  })

  test('is undefined when a required dependency resolves to no entry', () => {
    const lock = baseLock()
    lock.packages['@fx/api/lib'] = ['lib@1.0.0', '', { dependencies: { gone: '^1' } }, 'sha512-l']
    const repo = new Repo(lock)
    expect(lockfileClosure({ repoRoot: repo.root, project: 'apps/api' })).toBeUndefined()
  })

  test('tolerates an optional peer that resolves to no entry', () => {
    const lock = baseLock()
    lock.packages['@fx/api/lib'] = [
      'lib@1.0.0',
      '',
      { peerDependencies: { gone: '*' } },
      'sha512-l',
    ]
    const repo = new Repo(lock)
    expect(lockfileClosure({ repoRoot: repo.root, project: 'apps/api' })).toBeDefined()
  })
})

describe('the global key of a project', () => {
  test('stays when only another project bumps a dependency, its manifest, override, patch or trust', () => {
    const repo = new Repo(baseLock())
    const { before, after } = repo.keyAfter({
      project: 'apps/api',
      change: () => {
        const lock = baseLock()
        lock.packages.ui = ['ui@2.1.0', '', { dependencies: { left: '^1' } }, 'sha512-ui21']
        lock.packages.left = ['left@1.1.0', '', {}, 'sha512-left11']
        lock.overrides = { left: '1.1.0' }
        lock.trustedDependencies = []
        lock.patchedDependencies = { 'ui@2.1.0': 'patches/ui@2.0.0.patch' }
        repo.writeLock(lock)
        repo.write({
          'apps/web/package.json': '{ "name": "@fx/web", "version": "2" }',
          'patches/ui@2.0.0.patch': 'patch v2',
        })
      },
    })
    expect(after).toBe(before)
  })

  test('changes for the project that bumped the dependency', () => {
    const repo = new Repo(baseLock())
    const { before, after } = repo.keyAfter({
      project: 'apps/web',
      change: () => {
        const lock = baseLock()
        lock.packages.left = ['left@1.1.0', '', {}, 'sha512-left11']
        repo.writeLock(lock)
      },
    })
    expect(after).not.toBe(before)
  })

  test('changes when a patch of its own package changes', () => {
    const repo = new Repo(baseLock())
    const { before, after } = repo.keyAfter({
      project: 'apps/web',
      change: () => repo.write({ 'patches/ui@2.0.0.patch': 'patch v2' }),
    })
    expect(after).not.toBe(before)
  })

  test('changes when its nested copy of a dependency moves to another version', () => {
    const repo = new Repo(baseLock())
    const { before, after } = repo.keyAfter({
      project: 'apps/api',
      change: () => {
        const lock = baseLock()
        lock.packages['@fx/api/lib'] = ['lib@1.0.1', '', {}, 'sha512-lib101']
        repo.writeLock(lock)
      },
    })
    expect(after).not.toBe(before)
  })

  test('changes when a nested copy it resolved is removed and it falls back to the hoisted version', () => {
    const repo = new Repo(baseLock())
    const { before, after } = repo.keyAfter({
      project: 'apps/api',
      change: () => {
        const lock = baseLock()
        delete lock.packages['@fx/api/lib']
        repo.writeLock(lock)
      },
    })
    expect(after).not.toBe(before)
  })

  test('stays when the version it resolves moves between the hoisted and a nested key', () => {
    const repo = new Repo(baseLock())
    const { before, after } = repo.keyAfter({
      project: 'apps/api',
      change: () => {
        const lock = baseLock()
        delete lock.packages['@fx/api/lib']
        lock.packages.lib = ['lib@1.0.0', '', {}, 'sha512-lib1']
        lock.packages['@fx/web/lib'] = ['lib@2.0.0', '', {}, 'sha512-lib2']
        repo.writeLock(lock)
      },
    })
    expect(after).toBe(before)
  })

  test('changes when a linked workspace bumps a dependency, its peer or its manifest', () => {
    const changes: Array<(repo: Repo) => void> = [
      (repo) => {
        const lock = baseLock()
        lock.packages.zod = [
          'zod@4.1.0',
          '',
          { peerDependencies: { typescript: '*' } },
          'sha512-z41',
        ]
        repo.writeLock(lock)
      },
      (repo) => {
        const lock = baseLock()
        lock.packages.typescript = ['typescript@6.0.1', '', {}, 'sha512-ts601']
        repo.writeLock(lock)
      },
      (repo) => repo.write({ 'packages/core/package.json': '{ "name": "@fx/core", "main": "x" }' }),
    ]
    for (const change of changes) {
      const repo = new Repo(baseLock())
      const { before, after } = repo.keyAfter({ project: 'apps/api', change: () => change(repo) })
      expect(after).not.toBe(before)
    }
  })

  test('changes for every project when a root dependency changes', () => {
    const repo = new Repo(baseLock())
    const { before, after } = repo.keyAfter({
      project: 'packages/core',
      change: () => {
        const lock = baseLock()
        lock.packages.turbo = ['turbo@2.1.0', '', {}, 'sha512-turbo21']
        repo.writeLock(lock)
      },
    })
    expect(after).not.toBe(before)
  })

  test('hashes the whole lockfile and every manifest for a project that is no workspace', () => {
    const repo = new Repo(baseLock())
    repo.write({ 'tools/x/package.json': '{ "name": "x" }' })
    const lockChange = repo.keyAfter({
      project: 'tools/x',
      change: () => {
        const lock = baseLock()
        lock.packages.left = ['left@1.1.0', '', {}, 'sha512-left11']
        repo.writeLock(lock)
      },
    })
    expect(lockChange.after).not.toBe(lockChange.before)
    const manifestChange = repo.keyAfter({
      project: 'tools/x',
      change: () =>
        repo.write({ 'apps/web/package.json': '{ "name": "@fx/web", "version": "3" }' }),
    })
    expect(manifestChange.after).not.toBe(manifestChange.before)
  })
})
