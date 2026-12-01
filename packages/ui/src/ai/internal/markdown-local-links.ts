type MarkdownNode = {
  type: string
  url?: string
  identifier?: string
  children?: MarkdownNode[]
}

const LOCAL_LINK_ROUTE = '/__atlas-local-link'
const LOCAL_LINK_PARAM = 'path'
const WEB_SOURCE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

export const isLocalLinkHref = (href: string): boolean =>
  href !== '' && !href.startsWith('#') && !WEB_SOURCE.test(href)

const markedHrefOf = (href: string): string =>
  `${LOCAL_LINK_ROUTE}?${LOCAL_LINK_PARAM}=${encodeURIComponent(href)}`

export const localLinkPathOf = (href: unknown): string | undefined => {
  if (typeof href !== 'string' || !href.startsWith(`${LOCAL_LINK_ROUTE}?`)) return undefined
  const path = new URLSearchParams(href.slice(LOCAL_LINK_ROUTE.length + 1)).get(LOCAL_LINK_PARAM)
  return path === null || path === '' ? undefined : path
}

function collectDefinitions(node: MarkdownNode, definitions: Map<string, string>) {
  if (node.type === 'definition' && node.identifier !== undefined && node.url !== undefined)
    definitions.set(node.identifier, node.url)
  for (const child of node.children ?? []) collectDefinitions(child, definitions)
}

function mark(node: MarkdownNode, definitions: Map<string, string>) {
  if (node.type === 'link' && node.url !== undefined && isLocalLinkHref(node.url))
    node.url = markedHrefOf(node.url)
  if (node.type === 'linkReference' && node.identifier !== undefined) {
    const url = definitions.get(node.identifier)
    if (url !== undefined && isLocalLinkHref(url)) {
      node.type = 'link'
      node.url = markedHrefOf(url)
    }
  }
  for (const child of node.children ?? []) mark(child, definitions)
}

export function remarkLocalLinks() {
  return (tree: MarkdownNode) => {
    const definitions = new Map<string, string>()
    collectDefinitions(tree, definitions)
    mark(tree, definitions)
  }
}
