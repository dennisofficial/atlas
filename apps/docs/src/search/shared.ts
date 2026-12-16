import { createSearchIndex, type SearchIndex } from './engine'
import { loadEntries } from './loader'

let cache: Promise<SearchIndex> | null = null

export function loadIndex(): Promise<SearchIndex> {
  if (cache !== null) return cache
  const request = loadEntries()
    .then((entries) => {
      const index = createSearchIndex({ entries })
      index.warm()
      return index
    })
    .catch((error: unknown) => {
      cache = null
      throw error
    })
  cache = request
  return request
}

export function resetIndex(): void {
  cache = null
}
