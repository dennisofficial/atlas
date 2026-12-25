import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import ts from 'typescript'

const ROOT = join(import.meta.dir, '../..')

const isDirective = (statement: ts.Statement) =>
  ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression)

const isAmbient = (statement: ts.Statement) =>
  ts.isModuleDeclaration(statement) &&
  (statement.modifiers ?? []).some((it) => it.kind === ts.SyntaxKind.DeclareKeyword)

const onlyDeclares = (statement: ts.Statement) =>
  (ts.isImportDeclaration(statement) && statement.importClause !== undefined) ||
  ts.isExportDeclaration(statement) ||
  ts.isExportAssignment(statement) ||
  ts.isInterfaceDeclaration(statement) ||
  ts.isTypeAliasDeclaration(statement) ||
  ts.isFunctionDeclaration(statement) ||
  ts.isClassDeclaration(statement) ||
  ts.isEnumDeclaration(statement) ||
  ts.isVariableStatement(statement) ||
  isAmbient(statement) ||
  isDirective(statement)

const importTimeEffects = (args: { path: string; source: string }) =>
  ts
    .createSourceFile(args.path, args.source, ts.ScriptTarget.Latest)
    .statements.filter((statement) => !onlyDeclares(statement))
    .map((statement) => args.source.slice(statement.pos, statement.end).trim())

const effectFreePackages = [
  ...new Bun.Glob('{packages,plugins,apps}/*/package.json').scanSync(ROOT),
]
  .filter((path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8')).sideEffects === false)
  .map((path) => dirname(path))
  .sort()

const modulesOf = (dir: string) =>
  [...new Bun.Glob('src/**/*.{ts,tsx}').scanSync(join(ROOT, dir))].filter(
    (path) => !path.includes('__tests__/'),
  )

describe('importTimeEffects', () => {
  it.each([
    ["import './register'", "import './register'"],
    ["window.name = 'atlas'", "window.name = 'atlas'"],
    ['for (const it of []) it()', 'for (const it of []) it()'],
  ])('reports %s', (source, effect) => {
    const quiet = "'use client'\nimport { a } from './a'\nexport const b = a\n"
    expect(importTimeEffects({ path: 'x.ts', source: `${quiet}${source}` })).toEqual([effect])
  })
})

describe('packages that declare sideEffects false', () => {
  it('include the packages whose barrels the test cache slices', () => {
    expect(effectFreePackages).toEqual(
      expect.arrayContaining(['packages/client', 'packages/core', 'packages/wire']),
    )
  })

  it.each(effectFreePackages)('%s runs no statement on import', (dir) => {
    const paths = modulesOf(dir)
    expect(paths.length).toBeGreaterThan(0)
    const effects = paths.flatMap((path) =>
      importTimeEffects({ path, source: readFileSync(join(ROOT, dir, path), 'utf8') }).map(
        (effect) => `${path}: ${effect}`,
      ),
    )
    expect(effects).toEqual([])
  })
})
