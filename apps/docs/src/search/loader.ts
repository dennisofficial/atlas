import type { SearchEntry } from './types'

let cache: Promise<SearchEntry[]> | null = null

export function loadEntries(): Promise<SearchEntry[]> {
  if (cache !== null) return cache
  const request = fetch('/search.json')
    .then((response) => {
      if (!response.ok) throw new Error(`search.json responded ${response.status}`)
      return response.json()
    })
    .then((data: unknown) => (Array.isArray(data) ? (data as SearchEntry[]) : []))
    .catch((error: unknown) => {
      cache = null
      throw error
    })
  cache = request
  return request
}

export function resetSearchCache(): void {
  cache = null
}
