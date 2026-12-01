type MarkdownNode = {
  type: string
  url?: string | undefined
  identifier?: string | undefined
  children?: MarkdownNode[] | undefined
}

const LOCAL_ROUTE = '/__atlas-local'
const LOCAL_PARAM = 'path'
const SCHEME = /^([a-z][a-z\d+.-]*):/i
const IMAGE_DATA = 'data:image/'

const schemeOf = (url: string): string | undefined => SCHEME.exec(url)?.[1]?.toLowerCase()

const isFragmentOrProtocolRelative = (url: string): boolean =>
  url === '' || url.startsWith('#') || url.startsWith('//')

export const isLocalSource = (url: string): boolean => {
  if (isFragmentOrProtocolRelative(url)) return false
  const scheme = schemeOf(url)
  return scheme === undefined || scheme === 'file'
}

export const isRemoteImageSource = (url: string): boolean => {
  if (isFragmentOrProtocolRelative(url)) return false
  const scheme = schemeOf(url)
  if (scheme === 'http' || scheme === 'https' || scheme === 'blob') return true
  return scheme === 'data' && url.slice(0, IMAGE_DATA.length).toLowerCase() === IMAGE_DATA
}

const markedSourceOf = (path: string): string =>
  `${LOCAL_ROUTE}?${LOCAL_PARAM}=${encodeURIComponent(path)}`

const pathOf = (source: unknown): string | undefined => {
  if (typeof source !== 'string' || !source.startsWith(`${LOCAL_ROUTE}?`)) return undefined
  const path = new URLSearchParams(source.slice(LOCAL_ROUTE.length + 1)).get(LOCAL_PARAM)
  return path === null || path === '' ? undefined : path
}

export const localImagePathOf = pathOf
export const localFilePathOf = pathOf

type ExpandArgs = {
  node: MarkdownNode
  definitions: ReadonlyMap<string, string>
  cacheAllImages: boolean
}

const definitionUrlOf = (args: ExpandArgs): string | undefined => {
  const identifier = args.node.identifier
  return identifier === undefined ? undefined : args.definitions.get(identifier)
}

const routesImage = (args: { url: string; cacheAllImages: boolean }): boolean =>
  isLocalSource(args.url) || (args.cacheAllImages && isRemoteImageSource(args.url))

const expandedOf = (args: ExpandArgs): MarkdownNode => {
  const { node, cacheAllImages } = args
  if (node.type === 'imageReference' || node.type === 'linkReference') {
    const url = definitionUrlOf(args)
    if (url === undefined) return node
    const routes =
      node.type === 'imageReference' ? routesImage({ url, cacheAllImages }) : isLocalSource(url)
    if (!routes) return node
    return {
      ...node,
      type: node.type === 'imageReference' ? 'image' : 'link',
      url: markedSourceOf(url),
    }
  }
  if (node.url === undefined) return node
  const routes =
    node.type === 'image'
      ? routesImage({ url: node.url, cacheAllImages })
      : node.type === 'link' && isLocalSource(node.url)
  return routes ? { ...node, url: markedSourceOf(node.url) } : node
}

function collectDefinitions(node: MarkdownNode, found: Map<string, string>): void {
  if (node.type === 'definition' && node.url !== undefined && node.identifier !== undefined)
    found.set(node.identifier, node.url)
  for (const child of node.children ?? []) collectDefinitions(child, found)
}

function walk(
  node: MarkdownNode,
  definitions: ReadonlyMap<string, string>,
  cacheAllImages: boolean,
) {
  const children = node.children
  if (children === undefined) return
  for (const [index, child] of children.entries())
    children[index] = expandedOf({ node: child, definitions, cacheAllImages })
  for (const child of children) walk(child, definitions, cacheAllImages)
}

const routesOf =
  (cacheAllImages: boolean) =>
  (root: MarkdownNode): void => {
    const definitions = new Map<string, string>()
    collectDefinitions(root, definitions)
    walk(root, definitions, cacheAllImages)
  }

export function remarkLocalSources() {
  return routesOf(false)
}

export function remarkLocalCaptures() {
  return routesOf(true)
}
