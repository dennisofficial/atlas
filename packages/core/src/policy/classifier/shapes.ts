import { isUnderPath, normalisePath } from './path-set'

const TEMPORARY_ROOTS: readonly string[] = ['/tmp', '/private/tmp', '/var/tmp', '/var/folders']

const HOME_ROOTS: ReadonlySet<string> = new Set(['Users', 'home'])

export function segmentsOf({ path }: { path: string }): readonly string[] {
  return normalisePath({ path })
    .split('/')
    .filter((segment) => segment.length > 0)
}

export function hasSegment({
  path,
  segments,
}: {
  path: string
  segments: ReadonlySet<string>
}): boolean {
  return segmentsOf({ path }).some((segment) => segments.has(segment))
}

function homeDotDirectory({ path }: { path: string }): string | undefined {
  const normalised = normalisePath({ path })
  const parts = segmentsOf({ path: normalised })

  if (parts[0] === '~') return parts[1]
  if (!normalised.startsWith('/')) return undefined
  if (parts[0] === undefined || !HOME_ROOTS.has(parts[0])) return undefined
  return parts[2]
}

export function insideTemporaryRoot({ path }: { path: string }): boolean {
  return TEMPORARY_ROOTS.some((directory) => isUnderPath({ directory, path }))
}

export function isPersonalDotPath({ path }: { path: string }): boolean {
  const topLevelUnderHome = homeDotDirectory({ path })
  return topLevelUnderHome !== undefined && topLevelUnderHome.startsWith('.')
}
