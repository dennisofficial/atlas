import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import ts from 'typescript'

import type { Api } from './reference-program'
import type { ReferenceEntryProse } from './reference-prose-types'
import {
  code,
  declarationOf,
  documentationOf,
  hasModifier,
  memberRows,
  parameterRows,
  parameterTypes,
  proseOf,
  shapeMembers,
  table,
  targetOf,
  typeName,
  typeParameters,
  visibleMembers,
} from './reference-values'

type Blocks = {
  signature: string
  table: string
  returns?: string | undefined
  returnsTable?: string | undefined
}

const examplesDirectory = resolve(import.meta.dir, '../examples')

const exampleSource = (file: string): string => {
  const path = resolve(examplesDirectory, `${file}.ts`)
  try {
    return readFileSync(path, 'utf8').trimEnd()
  } catch {
    throw new Error(`The reference points at \`examples/${file}.ts\`, which does not exist.`)
  }
}

const enumBlocks = (
  declaration: ts.EnumDeclaration,
  prose: ReferenceEntryProse,
  checker: ts.TypeChecker,
): Blocks => {
  const signature = [
    `enum ${declaration.name.getText()} {`,
    ...declaration.members.map((member) => {
      const value = checker.getConstantValue(member)
      return `  ${member.name.getText()} = ${typeof value === 'string' ? `'${value}'` : String(value)}`
    }),
    '}',
  ].join('\n')
  const rows = declaration.members.map((member) => {
    const symbol = checker.getSymbolAtLocation(member.name)
    return [
      code(member.name.getText()),
      code(String(checker.getConstantValue(member))),
      proseOf(prose.members, member.name.getText()) ??
        (symbol === undefined ? '' : documentationOf(symbol, checker)),
    ] as const
  })
  return { signature, table: table({ head: ['Member', 'Value', 'Description'], rows }) }
}

const classBlocks = (
  declaration: ts.ClassDeclaration,
  symbol: ts.Symbol,
  prose: ReferenceEntryProse,
  checker: ts.TypeChecker,
): Blocks => {
  const heritage = (declaration.heritageClauses ?? []).map((clause) => clause.getText()).join(' ')
  const abstract = hasModifier(declaration, ts.SyntaxKind.AbstractKeyword) ? 'abstract ' : ''
  const name = declaration.name?.getText() ?? ''
  const signature = `${abstract}class ${name}${typeParameters(declaration)}${heritage === '' ? '' : ` ${heritage}`}`
  const type = checker.getDeclaredTypeOfSymbol(symbol)
  const members = visibleMembers({ type, owner: declaration, checker })
  return {
    signature,
    table: table({
      head: ['Member', 'Type', 'Required', 'Description'],
      rows: memberRows({
        members,
        override: prose.members ?? {},
        node: declaration,
        checker,
      }),
    }),
  }
}

const typeBlocks = (
  declaration: ts.TypeAliasDeclaration | ts.InterfaceDeclaration,
  type: ts.Type,
  prose: ReferenceEntryProse,
  checker: ts.TypeChecker,
): Blocks => {
  const body =
    type.isUnion() &&
    ts.isTypeAliasDeclaration(declaration) &&
    ts.isTypeReferenceNode(declaration.type)
      ? declaration.type
      : checker.typeToTypeNode(
          type,
          declaration,
          ts.NodeBuilderFlags.NoTruncation |
            ts.NodeBuilderFlags.InTypeAlias |
            ts.NodeBuilderFlags.UseAliasDefinedOutsideCurrentScope |
            ts.NodeBuilderFlags.MultilineObjectLiterals,
        )
  if (!body) throw new Error(`Cannot render ${declaration.name.getText()}`)
  const definition = ts
    .createPrinter({ removeComments: true })
    .printNode(ts.EmitHint.Unspecified, body, declaration.getSourceFile())
  const signature = `type ${declaration.name.getText()}${typeParameters(declaration)} = ${definition}`
  const members = visibleMembers({ type, owner: undefined, checker })
  return {
    signature,
    table:
      members.length === 0
        ? ''
        : table({
            head: ['Field', 'Type', 'Required', 'Description'],
            rows: memberRows({
              members,
              override: prose.members ?? {},
              node: declaration,
              checker,
            }),
          }),
  }
}

const functionBlocks = (args: {
  name: string
  type: ts.Type
  node: ts.Node
  declaration: ts.Declaration | undefined
  prose: ReferenceEntryProse
  documented: ReadonlySet<string>
  checker: ts.TypeChecker
}): Blocks => {
  const signature = args.type.getCallSignatures()[0]
  if (signature === undefined) {
    return {
      signature: `const ${args.name}: ${typeName(args.type, args.node, args.checker)}`,
      table: '',
    }
  }
  const parts = {
    signature,
    node: args.node,
    checker: args.checker,
    documented: args.documented,
  }
  const override = args.prose.members ?? {}
  const rows = parameterRows({ ...parts, override })
  const returns = signature.getReturnType()
  const returned = shapeMembers({
    type: returns,
    documented: args.documented,
    checker: args.checker,
  })
  return {
    signature: `function ${args.name}${typeParameters(args.declaration)}(${parameterTypes(parts)}): ${typeName(returns, args.node, args.checker)}`,
    table:
      rows.length === 0
        ? ''
        : table({ head: ['Parameter', 'Type', 'Required', 'Description'], rows }),
    returns: typeName(returns, args.node, args.checker),
    returnsTable:
      returned.length === 0
        ? undefined
        : table({
            head: ['Member', 'Type', 'Required', 'Description'],
            rows: memberRows({
              members: returned,
              override,
              node: args.node,
              checker: args.checker,
            }),
          }),
  }
}

export const renderSymbol = (args: {
  name: string
  prose: ReferenceEntryProse
  api: Api
  documented: ReadonlySet<string>
}): string => {
  const { checker } = args.api
  const symbol = args.api.exports.get(args.name)
  if (symbol === undefined) {
    throw new Error(`The SDK no longer exports \`${args.name}\`. Update the reference prose.`)
  }
  const resolved = targetOf(symbol, checker)
  const declaration = declarationOf(resolved)
  const isTypeDeclaration =
    declaration !== undefined &&
    (ts.isTypeAliasDeclaration(declaration) || ts.isInterfaceDeclaration(declaration))
  const node = declaration ?? ({} as ts.Node)
  const type = isTypeDeclaration
    ? checker.getDeclaredTypeOfSymbol(resolved)
    : checker.getTypeOfSymbolAtLocation(resolved, node)

  const blocks: Blocks =
    declaration !== undefined && ts.isEnumDeclaration(declaration)
      ? enumBlocks(declaration, args.prose, checker)
      : declaration !== undefined && ts.isClassDeclaration(declaration)
        ? classBlocks(declaration, resolved, args.prose, checker)
        : isTypeDeclaration &&
            (ts.isTypeAliasDeclaration(declaration) || ts.isInterfaceDeclaration(declaration))
          ? typeBlocks(declaration, type, args.prose, checker)
          : functionBlocks({
              name: args.name,
              type,
              node,
              declaration,
              prose: args.prose,
              documented: args.documented,
              checker,
            })

  const summary = args.prose.summary ?? documentationOf(resolved, checker)
  if (summary === '') throw new Error(`\`${args.name}\` has no summary and no doc comment.`)

  const rendered = [`### ${args.name}`, ['```ts', blocks.signature, '```'].join('\n'), summary]
  if (blocks.table !== '') rendered.push(blocks.table)
  if (blocks.returns !== undefined) rendered.push(`Returns ${code(blocks.returns)}.`)
  if (blocks.returnsTable !== undefined) rendered.push(blocks.returnsTable)
  if (args.prose.exampleFile !== undefined) {
    rendered.push(['```ts', exampleSource(args.prose.exampleFile), '```'].join('\n'))
  }
  return rendered.join('\n\n')
}
