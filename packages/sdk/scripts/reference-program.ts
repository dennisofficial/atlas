import { resolve } from 'node:path'

import ts from 'typescript'

export { isSdkEntryFiles, sdkEntryFiles, sdkEntryFilesOf } from './reference-entries'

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
    const source = program.getSourceFile(resolve(file))
    if (source === undefined) continue
    const moduleSymbol = checker.getSymbolAtLocation(source)
    if (moduleSymbol === undefined) continue
    for (const symbol of checker.getExportsOfModule(moduleSymbol)) {
      exports.set(symbol.name, symbol)
    }
  }
  return { checker, exports }
}
