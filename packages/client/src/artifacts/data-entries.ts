import type { ArtifactDataEntry } from '@dltech/atlas-wire/web'

const byKey = (a: ArtifactDataEntry, b: ArtifactDataEntry): number =>
  a.key < b.key ? -1 : a.key > b.key ? 1 : 0

const matchesQuery =
  (query: string) =>
  (entry: ArtifactDataEntry): boolean =>
    entry.key.toLowerCase().includes(query)

export function sortedDataEntries(entries: readonly ArtifactDataEntry[]): ArtifactDataEntry[] {
  return [...entries].sort(byKey)
}

export function filteredDataEntries(args: {
  entries: readonly ArtifactDataEntry[]
  query: string
}): ArtifactDataEntry[] {
  const query = args.query.trim().toLowerCase()
  const matching = query === '' ? args.entries : args.entries.filter(matchesQuery(query))
  return sortedDataEntries(matching)
}
