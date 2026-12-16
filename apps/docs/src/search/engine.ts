import { createLexicalIndex } from './lexical'
import { buildSemanticIndex, type SemanticIndex } from './semantic'
import { matchesIdentifier } from './text'
import type { SearchEntry } from './types'

export type SearchIndex = {
  search: (query: string) => SearchEntry[]
  searchMore: (query: string) => Promise<SearchEntry[]>
  warm: () => void
}

export type SearchIndexOptions = {
  entries: SearchEntry[]
  buildSemantic?: (entries: SearchEntry[]) => Promise<SemanticIndex>
}

const LEXICAL_WEIGHT = 1.2
const SEMANTIC_WEIGHT = 1
const RANK_OFFSET = 20

export function createSearchIndex({
  entries,
  buildSemantic = buildSemanticIndex,
}: SearchIndexOptions): SearchIndex {
  const lexical = createLexicalIndex({ entries })
  const byUrl = new Map(entries.map((entry) => [entry.url, entry]))
  let semantic: SemanticIndex | null = null
  let pending: Promise<SemanticIndex | null> | null = null

  function warm(): void {
    if (semantic !== null || pending !== null) return
    pending = buildSemantic(entries)
      .then((index) => {
        semantic = index
        return index
      })
      .catch(() => null)
  }

  async function searchMore(query: string): Promise<SearchEntry[]> {
    const asked = query.trim()
    if (!asked) return []
    warm()
    const lexicalResults = lexical.search(asked)
    const index = semantic ?? (pending === null ? null : await pending)
    if (index === null) return lexicalResults
    return fuse({
      query: asked,
      byUrl,
      lexical: lexicalResults.map((entry) => entry.url),
      semantic: index.search(asked),
    })
  }

  return {
    search: (query) => lexical.search(query),
    searchMore,
    warm,
  }
}

export function fuse({
  query,
  byUrl,
  lexical,
  semantic,
}: {
  query: string
  byUrl: Map<string, SearchEntry>
  lexical: string[]
  semantic: string[]
}): SearchEntry[] {
  const scores = new Map<string, number>()
  function add(urls: string[], weight: number): void {
    urls.forEach((url, rank) => {
      scores.set(url, (scores.get(url) ?? 0) + weight / (RANK_OFFSET + rank))
    })
  }
  add(lexical, LEXICAL_WEIGHT)
  add(semantic, SEMANTIC_WEIGHT)

  const ranked = [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([url]) => byUrl.get(url))
    .filter((entry): entry is SearchEntry => entry !== undefined)

  const rankOf = new Map(lexical.map((url, rank) => [url, rank]))
  const exact = ranked
    .filter((entry) => matchesIdentifier({ query, entry }))
    .sort(
      (a, b) =>
        (rankOf.get(a.url) ?? Number.MAX_SAFE_INTEGER) -
        (rankOf.get(b.url) ?? Number.MAX_SAFE_INTEGER),
    )
  const exactUrls = new Set(exact.map((entry) => entry.url))
  return [...exact, ...ranked.filter((entry) => !exactUrls.has(entry.url))]
}
