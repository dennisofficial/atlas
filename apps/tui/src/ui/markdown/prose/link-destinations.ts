import { fromMarkdown } from 'mdast-util-from-markdown'

type MarkdownNode = {
  type: string
  url?: string | undefined
  identifier?: string | undefined
  position?:
    | {
        start: { offset?: number | undefined }
        end: { offset?: number | undefined }
      }
    | undefined
  children?: readonly MarkdownNode[] | undefined
}

export type LinkDestinations = {
  readonly destinationOf: (raw: string) => string | undefined
}

const LINK_TYPES: ReadonlySet<string> = new Set(['link', 'linkReference'])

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
  if (args.node.url !== undefined) return args.node.url
  if (args.node.identifier === undefined) return undefined
  return args.definitions.get(args.node.identifier)
}

const spanOf = (node: MarkdownNode, source: string): string | undefined => {
  const start = node.position?.start.offset
  const end = node.position?.end.offset
  if (start === undefined || end === undefined) return undefined
  return source.slice(start, end)
}

export const linkDestinationsOf = (source: string): ReadonlyMap<string, string> => {
  const root = fromMarkdown(source)
  const definitions = definitionsOf(root)
  const found = new Map<string, string>()
  const collect = (node: MarkdownNode): void => {
    if (LINK_TYPES.has(node.type)) {
      const destination = destinationOf({ node, definitions })
      const raw = spanOf(node, source)
      if (destination !== undefined && raw !== undefined) found.set(raw, destination)
    }
    for (const child of node.children ?? []) collect(child)
  }
  collect(root)
  return found
}

export const lazyLinkDestinations = (source: string): LinkDestinations => {
  let found: ReadonlyMap<string, string> | undefined
  return {
    destinationOf: (raw) => {
      found ??= linkDestinationsOf(source)
      return found.get(raw)
    },
  }
}
