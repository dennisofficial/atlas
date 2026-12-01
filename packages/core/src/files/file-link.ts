export type FileLink = { path: string } | null | undefined

const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/

const decodedSegment = (segment: string): string | null => {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

const segmentsOf = (value: string): string[] | null => {
  const segments: string[] = []
  for (const segment of value.split('/')) {
    const decoded = decodedSegment(segment)
    if (decoded === null) return null
    segments.push(decoded)
  }
  return segments
}

const normalized = (segments: readonly string[]): string[] | null => {
  const result: string[] = []
  for (const segment of segments) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (result.length === 0) return null
      result.pop()
      continue
    }
    result.push(segment)
  }
  return result
}

const directoryOf = (path: string): string[] => {
  const slash = path.lastIndexOf('/')
  return slash === -1 ? [] : path.slice(0, slash).split('/')
}

export function fileLinkOf(args: { href: string; path: string }): FileLink {
  const { href, path } = args
  if (href === '') return undefined
  if (href.startsWith('#') || href.startsWith('//')) return undefined
  if (SCHEME.test(href)) return undefined

  const target = href.split('#')[0]?.split('?')[0] ?? ''
  if (target === '') return null

  const targetSegments = segmentsOf(target)
  if (targetSegments === null) return null

  const base = target.startsWith('/') ? [] : directoryOf(path)
  const resolved = normalized([...base, ...targetSegments])
  if (resolved === null || resolved.length === 0) return null

  return { path: resolved.join('/') }
}
