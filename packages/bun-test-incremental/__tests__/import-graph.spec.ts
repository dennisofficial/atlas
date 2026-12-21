import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { traceImports } from '../src/import-graph'

const roots: string[] = []
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

const PURE = '{ "name": "pure", "sideEffects": false }'

function makeDir(files: Record<string, string>) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'import-graph-')))
  roots.push(root)
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return root
}

function traced(files: Record<string, string>) {
  const root = makeDir(files)
  const result = traceImports({ entry: join(root, 'main.ts'), repoRoot: root })
  const slices = Object.fromEntries(
    [...result.slices].map(([file, names]) => [relative(root, file), [...names].sort()]),
  )
  return { ...result, files: result.files.map((file) => relative(root, file)).sort(), slices }
}

const barrel = (manifest: string) => ({
  'lib/package.json': manifest,
  'lib/index.ts': "export * from './a'\nexport * from './b'\nexport * from './nested'",
  'lib/a.ts': 'export const a = 1',
  'lib/b.ts': 'export const b = 2',
  'lib/nested/index.ts': "export * from './deep'\nexport * from './shallow'",
  'lib/nested/deep.ts': 'export const deep = 3',
  'lib/nested/shallow.ts': 'export const shallow = 4',
})

describe('traceImports', () => {
  test('follows static, dynamic and required local imports', () => {
    const result = traced({
      'main.ts': "import './a'\nawait import('./b')\nrequire('./c')",
      'a.ts': 'export const a = 1',
      'b.ts': 'export const b = 1',
      'c.ts': 'export const c = 1',
    })
    expect(result.failure).toBeUndefined()
    expect(result.files).toEqual(['a.ts', 'b.ts', 'c.ts', 'main.ts'])
  })

  test('a file that fails to parse is reported by name', () => {
    const result = traced({ 'main.ts': "import './broken'", 'broken.ts': 'const = ;' })
    expect(result.failure).toBe('could not trace imports of broken.ts')
  })
})

describe('traceImports through a side-effect-free package', () => {
  test('follows only the star re-exports that supply the imported names', () => {
    const result = traced({
      ...barrel(PURE),
      'main.ts': "import { a, deep } from './lib'\nconsole.log(a, deep)",
    })
    expect(result.files).toEqual([
      'lib/a.ts',
      'lib/index.ts',
      'lib/nested/deep.ts',
      'lib/nested/index.ts',
      'main.ts',
    ])
  })

  test('follows every re-export when the package does not declare sideEffects false', () => {
    for (const manifest of ['{ "name": "lib" }', '{ "name": "lib", "sideEffects": ["*.css"] }']) {
      const result = traced({
        ...barrel(manifest),
        'main.ts': "import { a } from './lib'\nconsole.log(a)",
      })
      expect(result.files).toContain('lib/b.ts')
      expect(result.files).toContain('lib/nested/shallow.ts')
    }
  })

  test('a namespace, dynamic or side-effect import follows every re-export', () => {
    for (const main of [
      "import * as lib from './lib'\nconsole.log(lib)",
      "const lib = await import('./lib')\nconsole.log(lib)",
      "import './lib'",
    ]) {
      const result = traced({ ...barrel(PURE), 'main.ts': main })
      expect(result.files).toContain('lib/b.ts')
      expect(result.files).toContain('lib/nested/shallow.ts')
    }
  })

  test('routes a renamed re-export and a namespace re-export by their exported names', () => {
    const result = traced({
      ...barrel(PURE),
      'lib/index.ts':
        "export { a as renamed } from './a'\nexport * as space from './nested'\nexport { b } from './b'",
      'main.ts': "import { renamed, space } from './lib'\nconsole.log(renamed, space)",
    })
    expect(result.files).toContain('lib/a.ts')
    expect(result.files).toContain('lib/nested/shallow.ts')
    expect(result.files).not.toContain('lib/b.ts')
  })

  test('routes a default import through a renamed default re-export', () => {
    const result = traced({
      ...barrel(PURE),
      'lib/index.ts': "export { default as Thing } from './thing'\nexport * from './a'",
      'lib/thing.ts': 'export default 5',
      'main.ts': "import Default, { Thing } from './lib'\nconsole.log(Default, Thing)",
    })
    expect(result.files).toEqual(['lib/index.ts', 'lib/thing.ts', 'main.ts'])
  })

  test('a name no star re-export supplies follows every star re-export', () => {
    const result = traced({
      ...barrel(PURE),
      'main.ts': "import { missing } from './lib'\nconsole.log(missing)",
    })
    expect(result.files).toContain('lib/a.ts')
    expect(result.files).toContain('lib/b.ts')
    expect(result.files).toContain('lib/nested/shallow.ts')
  })

  test('a module that the barrel re-exports from an impure package is always followed', () => {
    const result = traced({
      ...barrel(PURE),
      'lib/index.ts':
        "export * from './a'\nexport * from '../impure/star'\nexport { named } from '../impure/named'",
      'impure/package.json': '{ "name": "impure" }',
      'impure/star.ts': 'globalThis.star = true\nexport const star = 1',
      'impure/named.ts': 'globalThis.named = true\nexport const named = 1',
      'main.ts': "import { a } from './lib'\nconsole.log(a)",
    })
    expect(result.files).toContain('impure/star.ts')
    expect(result.files).toContain('impure/named.ts')
  })

  test('names that reach a module before it is traced are all followed', () => {
    const result = traced({
      ...barrel(PURE),
      'via.ts': "import { a } from './lib'\nexport { deep } from './lib'\nconsole.log(a)",
      'main.ts': "import { deep } from './via'\nconsole.log(deep)",
    })
    expect(result.files).toContain('lib/a.ts')
    expect(result.files).toContain('lib/nested/deep.ts')
    expect(result.files).not.toContain('lib/b.ts')
  })

  test('the imports of a followed module keep their own names', () => {
    const result = traced({
      ...barrel(PURE),
      'lib/a.ts': "import { shallow } from './nested'\nexport const a = shallow",
      'main.ts': "import { a } from './lib'\nconsole.log(a)",
    })
    expect(result.files).toContain('lib/nested/shallow.ts')
    expect(result.files).not.toContain('lib/nested/deep.ts')
    expect(result.files).not.toContain('lib/b.ts')
  })

  test('slices each re-exporting module by the names imported through it', () => {
    const result = traced({
      ...barrel(PURE),
      'main.ts': "export { b } from './lib'\nimport { a, deep } from './lib'\nconsole.log(a, deep)",
    })
    expect(result.slices).toEqual({
      'lib/index.ts': ['a', 'b', 'deep'],
      'lib/nested/index.ts': ['deep'],
    })
  })

  test('a namespace import or an impure package leaves the module whole', () => {
    const namespace = traced({
      ...barrel(PURE),
      'main.ts': "import * as lib from './lib'\nconsole.log(lib)",
    })
    expect(namespace.slices).toEqual({})
    const impure = traced({
      ...barrel('{ "name": "lib" }'),
      'main.ts': "import { a } from './lib'\nconsole.log(a)",
    })
    expect(impure.slices).toEqual({})
  })

  test('a local export shadows a star re-export of the same name', () => {
    const result = traced({
      ...barrel(PURE),
      'lib/index.ts': "export * from './a'\nexport * from './b'\nexport const b = 9",
      'main.ts': "import { b } from './lib'\nconsole.log(b)",
    })
    expect(result.files).toEqual(['lib/index.ts', 'main.ts'])
  })
})
