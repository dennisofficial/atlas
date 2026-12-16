import type { SearchEntry } from './types'

const STOPWORDS = new Set(
  'a an and are as at be by can could do does for from get got had has have how i if in into is it its me my of on or our please should so than that the their them then there these this to using was we were what when where which who why will with you your'.split(
    ' ',
  ),
)

export function tokensOf(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
}

export function fold(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '')
}

export function processTerm(term: string): string | null {
  if (term.length < 2 && !/^\d$/.test(term)) return null
  return STOPWORDS.has(term) ? null : term
}

export function matchesIdentifier({
  query,
  entry,
}: {
  query: string
  entry: SearchEntry
}): boolean {
  const asked = fold(query)
  if (asked.length < 3) return false
  const identifiers = [entry.title, entry.product, ...entry.keywords]
  return identifiers.some((identifier) => fold(identifier) === asked)
}
