import { describe, expect, test } from 'bun:test'
import { createSearchIndex, fuse } from '../engine'
import type { SemanticIndex } from '../semantic'
import type { SearchEntry } from '../types'
import { TASKS } from './fixtures'

const byUrl = new Map(TASKS.map((entry) => [entry.url, entry]))

describe('fuse', () => {
  test('keeps an exact identifier ahead of a stronger semantic hit', () => {
    const fused = fuse({
      query: 'createAgent',
      byUrl,
      lexical: ['/sdk/agents'],
      semantic: ['/sdk/reference', '/sdk/agents', '/sdk'],
    })
    expect(fused[0]?.url).toBe('/sdk/agents')
  })

  test('brings in a semantic-only result after the lexical ones', () => {
    const fused = fuse({
      query: 'stop paying every month',
      byUrl,
      lexical: [],
      semantic: ['/cloud/billing'],
    })
    expect(fused.map((entry) => entry.url)).toEqual(['/cloud/billing'])
  })

  test('drops a url that is no longer a page', () => {
    const fused = fuse({
      query: 'billing',
      byUrl,
      lexical: ['/gone'],
      semantic: ['/cloud/billing'],
    })
    expect(fused.map((entry) => entry.url)).toEqual(['/cloud/billing'])
  })
})

async function indexWith(semantic: SemanticIndex) {
  return createSearchIndex({
    entries: TASKS,
    buildSemantic: () => Promise.resolve(semantic),
  })
}

describe('search index', () => {
  test('answers from the lexical pass before any semantic work', async () => {
    let built = false
    const index = createSearchIndex({
      entries: TASKS,
      buildSemantic: () => {
        built = true
        return Promise.resolve({ search: () => [] })
      },
    })
    expect(index.search('connect github')[0]?.url).toBe('/cloud/connect-github')
    expect(built).toBe(false)
    await index.searchMore('connect github')
    expect(built).toBe(true)
  })

  test('merges semantic hits into the results', async () => {
    const index = await indexWith({ search: () => ['/cloud/billing'] })
    const results = await index.searchMore('stop paying every month')
    expect(results.map((entry) => entry.url)).toContain('/cloud/billing')
  })

  test('falls back to lexical results when the model fails to load', async () => {
    const index = createSearchIndex({
      entries: TASKS,
      buildSemantic: () => Promise.reject(new Error('model failed')),
    })
    const results = await index.searchMore('connect github')
    expect(results[0]?.url).toBe('/cloud/connect-github')
  })

  test('keeps answering when the model fails, every time', async () => {
    const index = createSearchIndex({
      entries: TASKS,
      buildSemantic: () => Promise.reject(new Error('model failed')),
    })
    await index.searchMore('billing')
    const again = await index.searchMore('billing')
    expect(again.map((entry) => entry.url)).toContain('/cloud/billing')
  })

  test('builds the semantic index once for many searches', async () => {
    let builds = 0
    const index = createSearchIndex({
      entries: TASKS,
      buildSemantic: () => {
        builds += 1
        return Promise.resolve({ search: () => [] })
      },
    })
    index.warm()
    await index.searchMore('a')
    await index.searchMore('b')
    expect(builds).toBe(1)
  })

  test('keeps an exact identifier first after fusion', async () => {
    const index = await indexWith({ search: () => ['/sdk/reference', '/sdk'] })
    const results = await index.searchMore('createAgent')
    expect(results[0]?.url).toBe('/sdk/agents')
  })

  test('returns nothing for a blank query', async () => {
    const index = await indexWith({ search: () => ['/cloud/billing'] })
    expect(await index.searchMore('   ')).toEqual([])
  })
})

describe('search entry shape', () => {
  test('every fixture carries the fields the components read', () => {
    for (const entry of TASKS as SearchEntry[]) {
      expect(entry.url.startsWith('/')).toBe(true)
      expect(entry.title.length).toBeGreaterThan(0)
      expect(Array.isArray(entry.keywords)).toBe(true)
    }
  })
})
