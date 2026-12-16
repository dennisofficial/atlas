import MiniSearch from 'minisearch'
import { matchesIdentifier, processTerm, tokensOf } from './text'
import type { SearchEntry } from './types'

type Document = SearchEntry & { id: number }

export type LexicalIndex = {
  search: (query: string) => SearchEntry[]
}

export function createLexicalIndex({ entries }: { entries: SearchEntry[] }): LexicalIndex {
  const documents: Document[] = entries.map((entry, position) => ({ ...entry, id: position }))
  const mini = new MiniSearch<Document>({
    idField: 'id',
    fields: ['title', 'excerpt', 'keywords', 'product'],
    storeFields: ['url', 'product', 'title', 'excerpt', 'keywords'],
    tokenize: tokensOf,
    processTerm,
    searchOptions: {
      boost: { title: 4, keywords: 3, excerpt: 1, product: 0.5 },
      prefix: true,
      fuzzy: 0.2,
    },
  })
  mini.addAll(documents)

  const byId = new Map(documents.map((document) => [document.id, document]))

  function collect(query: string, combineWith: 'AND' | 'OR'): SearchEntry[] {
    return mini
      .search(query, { combineWith })
      .map((result) => byId.get(Number(result.id)))
      .filter((entry): entry is Document => entry !== undefined)
      .map(({ id: _id, ...entry }) => entry)
  }

  function search(query: string): SearchEntry[] {
    const asked = query.trim()
    if (!asked) return []
    const found = collect(asked, 'AND')
    const ranked = found.length > 0 ? found : collect(asked, 'OR')
    const exact = ranked.filter((entry) => matchesIdentifier({ query: asked, entry }))
    const exactUrls = new Set(exact.map((entry) => entry.url))
    return [...exact, ...ranked.filter((entry) => !exactUrls.has(entry.url))]
  }

  return { search }
}
