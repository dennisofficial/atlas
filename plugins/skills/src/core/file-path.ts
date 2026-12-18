export type SkillPathResult = { ok: true; path: string } | { ok: false; reason: string }

const ABSOLUTE = /^([/\\]|[A-Za-z]:[\\/])/

const isPlaceholder = (segment: string): boolean => segment === '' || segment === '.'

export const skillPathOf = (raw: string): SkillPathResult => {
  const trimmed = raw.trim()
  if (trimmed === '') return { ok: false, reason: 'the path is empty' }
  if (ABSOLUTE.test(trimmed))
    return {
      ok: false,
      reason: 'the path is absolute, and a skill path is relative to the skill root',
    }

  const segments: string[] = []
  for (const segment of trimmed.split('/')) {
    if (isPlaceholder(segment)) continue
    if (segment === '..') {
      if (segments.length === 0)
        return {
          ok: false,
          reason: 'the path leaves the skill root, which holds no file outside it',
        }
      segments.pop()
      continue
    }
    segments.push(segment)
  }

  if (segments.length === 0) return { ok: false, reason: 'the path names no file' }
  return { ok: true, path: segments.join('/') }
}
