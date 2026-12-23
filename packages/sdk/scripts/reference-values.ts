import ts from 'typescript'

export const cellFlags =
  ts.TypeFormatFlags.NoTruncation |
  ts.TypeFormatFlags.InTypeAlias |
  ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope

const referenceFlags =
  ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope

const printable = (text: string): string =>
  text
    .replaceAll(/import\("[^"]+"\)\./g, '')
    .replaceAll('z.core.', 'z.')
    .replaceAll(/ZodType<[^<>]*(?:<[^<>]*>[^<>]*)*>/g, 'ZodType')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim()

export const code = (text: string): string =>
  `\`${printable(text).replace(/\s+/g, ' ').replaceAll('|', '\\|')}\``

export const table = (args: {
  head: readonly string[]
  rows: readonly (readonly string[])[]
}): string => {
  const rows = args.rows.filter((row) => row.some((cell) => cell.trim() !== ''))
  if (rows.length === 0) return ''
  return [
    `| ${args.head.join(' | ')} |`,
    `| ${args.head.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ].join('\n')
}

export const documentationOf = (symbol: ts.Symbol, checker: ts.TypeChecker): string =>
  printable(ts.displayPartsToString(symbol.getDocumentationComment(checker))).replace(/\s+/g, ' ')

export const declarationOf = (symbol: ts.Symbol): ts.Declaration | undefined =>
  symbol.valueDeclaration ?? symbol.declarations?.[0]

export const targetOf = (symbol: ts.Symbol, checker: ts.TypeChecker): ts.Symbol =>
  symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol

export const hasModifier = (node: ts.Node, kind: ts.SyntaxKind): boolean =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((mod) => mod.kind === kind)

export const typeParameters = (declaration: ts.Declaration | undefined): string => {
  if (declaration === undefined) return ''
  const holder =
    ts.isVariableDeclaration(declaration) &&
    declaration.initializer !== undefined &&
    ts.isFunctionLike(declaration.initializer)
      ? declaration.initializer
      : declaration
  const params = holder as
    | ts.SignatureDeclaration
    | ts.ClassLikeDeclaration
    | ts.TypeAliasDeclaration
  const declared =
    ts.isFunctionLike(params) || ts.isClassLike(params) || ts.isTypeAliasDeclaration(params)
      ? params.typeParameters
      : undefined
  return declared === undefined ? '' : `<${declared.map((param) => param.getText()).join(', ')}>`
}

const declares = (member: ts.Symbol, kind: ts.SyntaxKind): boolean =>
  (member.declarations ?? []).some((declaration) => hasModifier(declaration, kind))

const PRIMITIVE_FLAGS =
  ts.TypeFlags.StringLike |
  ts.TypeFlags.NumberLike |
  ts.TypeFlags.BooleanLike |
  ts.TypeFlags.BigIntLike |
  ts.TypeFlags.ESSymbolLike

export const proseOf = (
  members: Readonly<Record<string, string>> | undefined,
  name: string,
): string | undefined =>
  members !== undefined && Object.hasOwn(members, name) ? members[name] : undefined

export const visibleMembers = (args: {
  type: ts.Type
  owner: ts.Declaration | undefined
  checker: ts.TypeChecker
}): readonly ts.Symbol[] =>
  args.type.isUnion() || (args.type.flags & PRIMITIVE_FLAGS) !== 0
    ? []
    : args.checker.getPropertiesOfType(args.type).filter((member) => {
        if (member.name.startsWith('_')) return false
        if (declares(member, ts.SyntaxKind.PrivateKeyword)) return false
        const isAbstract = declares(member, ts.SyntaxKind.AbstractKeyword)
        if (declares(member, ts.SyntaxKind.ProtectedKeyword) && !isAbstract) return false
        if (args.owner === undefined) return true
        return (
          isAbstract ||
          (member.declarations ?? []).some((declaration) => declaration.parent === args.owner)
        )
      })

const declaredTypeOf = (member: ts.Symbol): string | undefined => {
  const declaration = declarationOf(member)
  if (declaration === undefined) return undefined
  if (!ts.isPropertySignature(declaration) && !ts.isPropertyDeclaration(declaration)) {
    return undefined
  }
  return declaration.type?.getText()
}

const intersectionText = (args: {
  type: ts.Type
  node: ts.Node
  checker: ts.TypeChecker
}): string | undefined => {
  if (!args.type.isIntersection()) return undefined
  const parts = args.type.types.map((part) =>
    part.getCallSignatures().length === 1 && args.checker.getPropertiesOfType(part).length === 0
      ? args.checker.typeToString(part, args.node, cellFlags)
      : undefined,
  )
  if (parts.some((part) => part === undefined)) return undefined
  return [...new Set(parts)].join(' & ')
}

export const memberRows = (args: {
  members: readonly ts.Symbol[]
  override: Readonly<Record<string, string>>
  node: ts.Node
  checker: ts.TypeChecker
}): readonly (readonly string[])[] =>
  args.members.map((member) => {
    const type = args.checker.getTypeOfSymbolAtLocation(member, args.node)
    const text =
      declaredTypeOf(member) ??
      intersectionText({ type, node: args.node, checker: args.checker }) ??
      args.checker.typeToString(type, args.node, cellFlags)
    return [
      code(member.name),
      code(text),
      (member.flags & ts.SymbolFlags.Optional) !== 0 ? 'no' : 'yes',
      proseOf(args.override, member.name) ?? documentationOf(member, args.checker),
    ] as const
  })

export const typeName = (type: ts.Type, node: ts.Node, checker: ts.TypeChecker): string => {
  const alias = type.aliasSymbol
  const args = type.aliasTypeArguments
  if (alias !== undefined) {
    return args === undefined || args.length === 0
      ? alias.name
      : `${alias.name}<${args.map((arg) => checker.typeToString(arg, node, cellFlags)).join(', ')}>`
  }
  return checker.typeToString(type, node, referenceFlags)
}

const isLocalAlias = (symbol: ts.Symbol, documented: ReadonlySet<string>): boolean => {
  if (documented.has(symbol.getName())) return false
  return (symbol.declarations ?? []).some((declaration) => {
    const file = declaration.getSourceFile()
    if (file.isDeclarationFile || file.fileName.includes('/node_modules/')) return false
    return true
  })
}

export const shapeMembers = (args: {
  type: ts.Type
  documented: ReadonlySet<string>
  checker: ts.TypeChecker
}): readonly ts.Symbol[] => {
  const parts = args.type.isUnion()
    ? args.type.types.filter(
        (part) => (part.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)) === 0,
      )
    : [args.type]
  const shape = (part: ts.Type): boolean =>
    (part.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) !== 0
  const objects = parts.filter(shape)
  const single = objects.length === 1 ? objects[0] : undefined
  if (single === undefined) return []
  const aliases = [args.type.aliasSymbol, single.aliasSymbol].filter(
    (symbol): symbol is ts.Symbol => symbol !== undefined,
  )
  if (!aliases.some((alias) => isLocalAlias(alias, args.documented))) return []
  return visibleMembers({ type: single, owner: undefined, checker: args.checker })
}

const isOptionalParameter = (parameter: ts.Symbol): boolean =>
  (parameter.flags & ts.SymbolFlags.Optional) !== 0 ||
  (parameter.valueDeclaration !== undefined &&
    ts.isParameter(parameter.valueDeclaration) &&
    parameter.valueDeclaration.questionToken !== undefined)

const isHandleMembers = (members: readonly ts.Symbol[]): boolean =>
  members.length > 0 &&
  members.every((member) =>
    (member.declarations ?? []).every(
      (declaration) =>
        ts.isMethodSignature(declaration) ||
        ts.isMethodDeclaration(declaration) ||
        ts.isPropertySignature(declaration),
    ),
  ) &&
  members.some((member) =>
    (member.declarations ?? []).some(
      (declaration) => ts.isMethodSignature(declaration) || ts.isMethodDeclaration(declaration),
    ),
  )

export const parameterRows = (args: {
  signature: ts.Signature
  node: ts.Node
  checker: ts.TypeChecker
  documented?: ReadonlySet<string>
  override?: Readonly<Record<string, string>>
}): readonly (readonly string[])[] =>
  args.signature.getParameters().flatMap((parameter): readonly (readonly string[])[] => {
    const node = parameter.valueDeclaration ?? args.node
    const type = args.checker.getTypeOfSymbolAtLocation(parameter, node)
    if (parameter.name.startsWith('__') && !type.isUnion()) {
      return memberRows({
        members: args.checker.getPropertiesOfType(type),
        override: args.override ?? {},
        node,
        checker: args.checker,
      })
    }
    const shape = shapeMembers({
      type,
      documented: args.documented ?? new Set<string>(),
      checker: args.checker,
    })
    if (shape.length > 0 && !isHandleMembers(shape)) {
      return memberRows({
        members: shape,
        override: args.override ?? {},
        node,
        checker: args.checker,
      })
    }
    return [
      [
        code(parameter.name),
        code(typeName(type, node, args.checker)),
        isOptionalParameter(parameter) ? 'no' : 'yes',
        proseOf(args.override, parameter.name) ?? documentationOf(parameter, args.checker),
      ],
    ]
  })

export const parameterTypes = (args: {
  signature: ts.Signature
  node: ts.Node
  checker: ts.TypeChecker
}): string =>
  args.signature
    .getParameters()
    .map((parameter) => {
      const node = parameter.valueDeclaration ?? args.node
      const type = args.checker.getTypeOfSymbolAtLocation(parameter, node)
      if (parameter.name.startsWith('__') && parameter.valueDeclaration !== undefined) {
        const props = args.checker
          .getPropertiesOfType(type)
          .map((property) => property.name)
          .join(', ')
        return `{ ${props} }: ${typeName(type, node, args.checker)}`
      }
      const optional = isOptionalParameter(parameter) ? '?' : ''
      return `${parameter.name}${optional}: ${typeName(type, node, args.checker)}`
    })
    .join(', ')
