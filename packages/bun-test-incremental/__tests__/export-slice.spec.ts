import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { exportSliceDigest, parseSliceKey, sliceSpec } from '../src/export-slice'

const roots: string[] = []
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

const BARREL = "export * from './a'\nexport * from './b'\nexport { c as renamed } from './c'"

const library = (overrides: Record<string, string> = {}) => ({
  'lib/package.json': '{ "name": "lib", "sideEffects": false }',
  'lib/index.ts': BARREL,
  'lib/a.ts': 'export const a = 1',
  'lib/b.ts': 'export const b = 2',
  'lib/c.ts': 'export const c = 3',
  'lib/d.ts': 'export const d = 4',
  'impure/package.json': '{ "name": "impure" }',
  'impure/effect.ts': 'globalThis.touched = true\nexport const effect = 1',
  ...overrides,
})

function digestOf(params: { files: Record<string, string>; names: string[] }) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'export-slice-')))
  roots.push(root)
  for (const [path, content] of Object.entries(params.files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return exportSliceDigest({
    file: join(root, 'lib/index.ts'),
    names: params.names,
    repoRoot: root,
  })
}

const sameSlice = (params: {
  base?: Record<string, string>
  edit: Record<string, string>
  names: string[]
}) =>
  digestOf({ files: library({ ...params.base, ...params.edit }), names: params.names }) ===
  digestOf({ files: library(params.base), names: params.names })

describe('exportSliceDigest', () => {
  test('ignores re-exports of names outside the slice', () => {
    expect(
      sameSlice({ edit: { 'lib/index.ts': `${BARREL}\nexport * from './d'` }, names: ['a'] }),
    ).toBe(true)
    expect(
      sameSlice({ edit: { 'lib/index.ts': `${BARREL}\nexport { d } from './d'` }, names: ['a'] }),
    ).toBe(true)
    expect(
      sameSlice({
        edit: { 'lib/index.ts': "export * from './a'\nexport { c as renamed } from './c'" },
        names: ['a'],
      }),
    ).toBe(true)
  })

  test('changes when a named export moves to another module', () => {
    expect(
      sameSlice({
        edit: { 'lib/index.ts': "export { d as a } from './d'\nexport * from './b'" },
        names: ['a'],
      }),
    ).toBe(false)
    expect(
      sameSlice({
        edit: { 'lib/index.ts': BARREL.replace('./c', './d').replace('c as', 'd as') },
        names: ['renamed'],
      }),
    ).toBe(false)
  })

  test('changes when a new star re-export also supplies a named export', () => {
    expect(
      sameSlice({
        edit: {
          'lib/index.ts': `${BARREL}\nexport * from './d'`,
          'lib/d.ts': 'export const a = 4',
        },
        names: ['a'],
      }),
    ).toBe(false)
  })

  test('changes when the module gains its own code', () => {
    expect(
      sameSlice({ edit: { 'lib/index.ts': `${BARREL}\nexport const extra = 5` }, names: ['a'] }),
    ).toBe(false)
  })

  test('changes when the module re-exports a module with side effects', () => {
    expect(
      sameSlice({
        edit: { 'lib/index.ts': `${BARREL}\nexport { effect } from '../impure/effect'` },
        names: ['a'],
      }),
    ).toBe(false)
  })

  test('changes when the package stops declaring sideEffects false', () => {
    const reExportsPurePackage = {
      'pure/package.json': '{ "name": "pure", "sideEffects": false }',
      'pure/p.ts': 'export const p = 5',
      'lib/index.ts': "export * from '../pure/p'",
    }
    expect(
      sameSlice({
        base: reExportsPurePackage,
        edit: { 'lib/package.json': '{ "name": "lib" }' },
        names: ['p'],
      }),
    ).toBe(false)
    expect(sameSlice({ edit: { 'lib/package.json': '{ "name": "lib" }' }, names: ['a'] })).toBe(
      false,
    )
  })

  test('a slice key spec round-trips its path and sorted names', () => {
    const spec = sliceSpec({ path: 'lib/index.ts', names: new Set(['b', 'a']) })
    expect(spec).toBe('lib/index.ts#a,b')
    expect(parseSliceKey(spec)).toEqual({ path: 'lib/index.ts', names: ['a', 'b'] })
  })
})
