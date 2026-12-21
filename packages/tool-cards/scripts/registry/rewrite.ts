import ts from 'typescript'

type Edit = { start: number; end: number; text: string }

const scriptKindOf = (filename: string): ts.ScriptKind =>
  filename.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS

const specifierNodes = (source: ts.SourceFile): ts.StringLiteralLike[] => {
  const nodes: ts.StringLiteralLike[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
        nodes.push(node.moduleSpecifier)
      }
    }
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      if (ts.isStringLiteral(node.argument.literal)) nodes.push(node.argument.literal)
    }
    if (ts.isCallExpression(node)) {
      const [argument] = node.arguments
      if (argument !== undefined && ts.isStringLiteral(argument)) {
        const isDynamic = node.expression.kind === ts.SyntaxKind.ImportKeyword
        const isRequire = ts.isIdentifier(node.expression) && node.expression.text === 'require'
        if (isDynamic || isRequire) nodes.push(argument)
      }
    }
    node.forEachChild(visit)
  }
  visit(source)
  return nodes
}

const parse = (args: { content: string; filename: string }): ts.SourceFile =>
  ts.createSourceFile(
    args.filename,
    args.content,
    ts.ScriptTarget.Latest,
    true,
    scriptKindOf(args.filename),
  )

export function importSpecifiers(args: { content: string; filename?: string }): string[] {
  const filename = args.filename ?? 'file.tsx'
  return specifierNodes(parse({ content: args.content, filename })).map((node) => node.text)
}

export function rewriteImports(args: {
  content: string
  filename?: string
  replacements: ReadonlyMap<string, string>
}): string {
  const filename = args.filename ?? 'file.tsx'
  const source = parse({ content: args.content, filename })
  const edits: Edit[] = []
  for (const node of specifierNodes(source)) {
    const replacement = args.replacements.get(node.text)
    if (replacement === undefined || replacement === node.text) continue
    edits.push({ start: node.getStart(source) + 1, end: node.getEnd() - 1, text: replacement })
  }
  return edits
    .sort((left, right) => right.start - left.start)
    .reduce(
      (content, edit) => `${content.slice(0, edit.start)}${edit.text}${content.slice(edit.end)}`,
      args.content,
    )
}

export function withUseClient(args: { content: string; filename: string }): string {
  if (!args.filename.endsWith('.tsx')) return args.content
  if (/^\s*['"]use client['"]/.test(args.content)) return args.content
  return `'use client'\n\n${args.content}`
}
