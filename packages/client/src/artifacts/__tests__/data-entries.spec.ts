import { describe, expect, it } from 'bun:test'
import type { ArtifactDataEntry } from '@dltech/atlas-wire/web'
import { filteredDataEntries, sortedDataEntries } from '../data-entries'

const entry = (key: string): ArtifactDataEntry => ({
  key,
  size: 2,
  updatedAt: '2026-01-01T00:00:00.000Z',
})

const keysOf = (entries: readonly ArtifactDataEntry[]): string[] => entries.map((row) => row.key)

describe('sortedDataEntries', () => {
  it('orders the entries by key and leaves the input alone', () => {
    const entries = [entry('user'), entry('api-key'), entry('Model')]
    expect(keysOf(sortedDataEntries(entries))).toEqual(['Model', 'api-key', 'user'])
    expect(keysOf(entries)).toEqual(['user', 'api-key', 'Model'])
  })

  it('accepts a readonly list', () => {
    const entries: readonly ArtifactDataEntry[] = [entry('b'), entry('a')]
    expect(keysOf(sortedDataEntries(entries))).toEqual(['a', 'b'])
  })
})

describe('filteredDataEntries', () => {
  const entries = [entry('user'), entry('api-key'), entry('Model'), entry('api-secret')]

  it('keeps the keys that hold the query, sorted', () => {
    expect(keysOf(filteredDataEntries({ entries, query: 'api' }))).toEqual([
      'api-key',
      'api-secret',
    ])
  })

  it('ignores case in the query and the key', () => {
    expect(keysOf(filteredDataEntries({ entries, query: 'MOD' }))).toEqual(['Model'])
  })

  it('returns every entry for a blank query', () => {
    expect(keysOf(filteredDataEntries({ entries, query: '  ' }))).toEqual([
      'Model',
      'api-key',
      'api-secret',
      'user',
    ])
  })

  it('returns nothing when no key holds the query', () => {
    expect(filteredDataEntries({ entries, query: 'missing' })).toEqual([])
  })
})
