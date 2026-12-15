import { fromMarkdown } from 'mdast-util-from-markdown'

type MarkdownNode = {
  type: string
  url?: string | undefined
  alt?: string | null | undefined
  identifier?: string | undefined
  children?: readonly MarkdownNode[] | undefined
}

export type MarkdownImage = { path: string; alt: string }

const definitionsOf = (root: MarkdownNode): ReadonlyMap<string, string> => {
  const found = new Map<string, string>()
  const collect = (node: MarkdownNode): void => {
    if (node.type === 'definition' && node.identifier !== undefined && node.url !== undefined)
      found.set(node.identifier, node.url)
    for (const child of node.children ?? []) collect(child)
  }
  collect(root)
  return found
}

const destinationOf = (args: {
  node: MarkdownNode
  definitions: ReadonlyMap<string, string>
}): string | undefined => {
  const { node, definitions } = args
  if (node.type === 'image') return node.url
  if (node.type !== 'imageReference' || node.identifier === undefined) return undefined
  return definitions.get(node.identifier)
}

const collectImages = (args: {
  node: MarkdownNode
  definitions: ReadonlyMap<string, string>
  found: MarkdownImage[]
}): MarkdownImage[] => {
  const path = destinationOf(args)
  if (path !== undefined && path !== '') args.found.push({ path, alt: args.node.alt ?? '' })
  for (const child of args.node.children ?? [])
    collectImages({ node: child, definitions: args.definitions, found: args.found })
  return args.found
}

export const markdownImagesOf = (text: string): readonly MarkdownImage[] => {
  if (!text.includes('![')) return []
  const root = fromMarkdown(text)
  return collectImages({ node: root, definitions: definitionsOf(root), found: [] })
}
