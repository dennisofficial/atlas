const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const WEEK_MS = 7 * DAY_MS
const MONTH_MS = 30 * DAY_MS
const YEAR_MS = 365 * DAY_MS
const UNKNOWN = '—'
const INITIAL_COUNT = 2
const WORD_SEPARATORS = /[^\p{L}\p{N}]+/u

export const initialsOf = (author: string): string => {
  const words = author.split(WORD_SEPARATORS).filter((word) => word.length > 0)
  const first = words[0]
  if (first === undefined) return '?'
  if (words.length === 1) return first.slice(0, INITIAL_COUNT).toUpperCase()
  return words
    .slice(0, INITIAL_COUNT)
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase()
}

export const commitAgeOf = ({ iso, now }: { iso: string; now: number }): string => {
  const committed = Date.parse(iso)
  if (Number.isNaN(committed)) return UNKNOWN
  const elapsed = Math.max(0, now - committed)
  if (elapsed < HOUR_MS) return `${Math.max(1, Math.floor(elapsed / MINUTE_MS))}m`
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)}h`
  if (elapsed < WEEK_MS) return `${Math.floor(elapsed / DAY_MS)}d`
  if (elapsed < MONTH_MS) return `${Math.floor(elapsed / WEEK_MS)}w`
  if (elapsed < YEAR_MS) return `${Math.floor(elapsed / MONTH_MS)}mo`
  return `${Math.floor(elapsed / YEAR_MS)}y`
}
