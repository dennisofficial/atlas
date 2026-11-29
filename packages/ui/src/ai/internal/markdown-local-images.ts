type MarkdownNode = {
  type: string
  url?: string
  children?: MarkdownNode[]
}

const LOCAL_IMAGE_ROUTE = '/__atlas-local-image'
const LOCAL_IMAGE_PARAM = 'path'
const WEB_SOURCE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i

export const isLocalImageSource = (url: string): boolean => url !== '' && !WEB_SOURCE.test(url)

const markedSourceOf = (path: string): string =>
  `${LOCAL_IMAGE_ROUTE}?${LOCAL_IMAGE_PARAM}=${encodeURIComponent(path)}`

export const localImagePathOf = (src: unknown): string | undefined => {
  if (typeof src !== 'string' || !src.startsWith(`${LOCAL_IMAGE_ROUTE}?`)) return undefined
  const path = new URLSearchParams(src.slice(LOCAL_IMAGE_ROUTE.length + 1)).get(LOCAL_IMAGE_PARAM)
  return path === null || path === '' ? undefined : path
}

function walk(node: MarkdownNode) {
  if (node.type === 'image' && node.url !== undefined && isLocalImageSource(node.url))
    node.url = markedSourceOf(node.url)
  for (const child of node.children ?? []) walk(child)
}

export function remarkLocalImages() {
  return walk
}
