import { join, resolve } from 'node:path'

import ts from 'typescript'

const repositoryRoot = resolve(import.meta.dir, '../../..')

export const sdkEntryFiles = (root: string = repositoryRoot): readonly string[] => [
  join(root, 'packages/sdk/src/index.ts'),
  join(root, 'packages/sdk/src/prebuilt/index.ts'),
  join(root, 'packages/sdk/src/workflow/index.ts'),
  join(root, 'packages/sdk/src/testing/index.ts'),
]

export const isSdkEntryFiles = (files: readonly string[]): boolean => {
  const entryFiles = sdkEntryFiles()
  return (
    files.length === entryFiles.length &&
    files.every((file, index) => resolve(file) === resolve(entryFiles[index] ?? ''))
  )
}

const compilerOptions: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2023,
  module: ts.ModuleKind.Preserve,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  strict: true,
  skipLibCheck: true,
  noEmit: true,
  types: ['bun'],
}

export type Api = {
  readonly checker: ts.TypeChecker
  readonly exports: ReadonlyMap<string, ts.Symbol>
}

export const loadApi = (files: readonly string[]): Api => {
  const program = ts.createProgram([...files], compilerOptions)
  const checker = program.getTypeChecker()
  const exports = new Map<string, ts.Symbol>()
  for (const file of files) {
    const source = program.getSourceFile(file)
    if (source === undefined) continue
    const moduleSymbol = checker.getSymbolAtLocation(source)
    if (moduleSymbol === undefined) continue
    for (const symbol of checker.getExportsOfModule(moduleSymbol)) {
      exports.set(symbol.name, symbol)
    }
  }
  return { checker, exports }
}
