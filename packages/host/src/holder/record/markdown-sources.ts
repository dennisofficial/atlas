import { captureSourceOf, ECaptureKind, type SourceCapture } from '@dltech/atlas-core'
import { fromMarkdown } from 'mdast-util-from-markdown'

type MarkdownNode = {
  type: string
  url?: string | undefined
  identifier?: string | undefined
  children?: readonly MarkdownNode[] | undefined
}

type Href = { kind: ECaptureKind; destination: string }

const KIND_OF = new Map<string, ECaptureKind>([
  ['image', ECaptureKind.Image],
  ['imageReference', ECaptureKind.Image],
  ['link', ECaptureKind.File],
  ['linkReference', ECaptureKind.File],
])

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

const collectHrefs = (args: {
  node: MarkdownNode
  definitions: ReadonlyMap<string, string>
  found: Href[]
}): Href[] => {
  const kind = KIND_OF.get(args.node.type)
  if (kind !== undefined) {
    const destination = destinationOf({ node: args.node, definitions: args.definitions })
    if (destination !== undefined && destination !== '') args.found.push({ kind, destination })
  }
  for (const child of args.node.children ?? [])
    collectHrefs({ node: child, definitions: args.definitions, found: args.found })
  return args.found
}

export const markdownSourcesOf = (args: {
  text: string
  baseDirectory?: string | undefined
}): SourceCapture[] => {
  const root = fromMarkdown(args.text)
  const definitions = definitionsOf(root)
  const seen = new Set<string>()
  const sources: SourceCapture[] = []
  for (const found of collectHrefs({ node: root, definitions, found: [] })) {
    const identity = `${found.kind}\u0000${found.destination}`
    if (seen.has(identity)) continue
    const capture = captureSourceOf({
      kind: found.kind,
      destination: found.destination,
      ordinal: sources.length,
      ...(args.baseDirectory === undefined ? {} : { baseDirectory: args.baseDirectory }),
    })
    if (capture === undefined) continue
    seen.add(identity)
    sources.push(capture)
  }
  return sources
}
