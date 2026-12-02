export type FileLink = { path: string } | null | undefined

const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/

const decodedOnce = (value: string): string | null => {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

export const normalizedFilePathOf = (path: string): string | undefined => {
  const segments: string[] = []
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (segments.length === 0) return undefined
      segments.pop()
      continue
    }
    segments.push(segment)
  }
  return segments.length === 0 ? undefined : segments.join('/')
}

const directoryPrefixOf = (path: string): string => {
  const slash = path.lastIndexOf('/')
  return slash === -1 ? '' : path.slice(0, slash + 1)
}

export function fileLinkOf(args: { href: string; path: string }): FileLink {
  const { href, path } = args
  if (href === '') return undefined
  if (href.startsWith('#') || href.startsWith('//')) return undefined
  if (SCHEME.test(href)) return undefined

  const target = href.split('#')[0]?.split('?')[0] ?? ''
  if (target === '') return null

  const decoded = decodedOnce(target)
  if (decoded === null) return null

  const base = decoded.startsWith('/') ? '' : directoryPrefixOf(path)
  const resolved = normalizedFilePathOf(`${base}${decoded}`)
  return resolved === undefined ? null : { path: resolved }
}
