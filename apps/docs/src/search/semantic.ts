import type { SearchEntry } from './types'

export type SemanticIndex = {
  search: (query: string, limit?: number) => string[]
}

type Document = { url: string; title: string; text: string }

const MIN_SCORE = 0.13

export async function buildSemanticIndex(entries: SearchEntry[]): Promise<SemanticIndex> {
  const { MiniSemanticSearch } = await import('mini-semantic-search')
  const index = await MiniSemanticSearch.create<Document>({
    fields: ['title', 'text'],
    storeFields: ['url'],
    idField: 'url',
    searchOptions: { keywordWeight: 0.6, minScore: MIN_SCORE },
  })
  await index.addAllAsync(entries.map(toDocument), { chunkSize: 50 })
  return {
    search: (query, limit = 12) =>
      index
        .search(query)
        .slice(0, limit)
        .map((result) => String(result.id)),
  }
}

function toDocument(entry: SearchEntry): Document {
  return {
    url: entry.url,
    title: entry.title,
    text: [entry.excerpt, ...entry.keywords].join(' '),
  }
}
