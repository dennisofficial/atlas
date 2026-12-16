import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { resetSearchCache } from '../loader'
import { loadIndex, resetIndex } from '../shared'
import { TASKS } from './fixtures'

let fetches = 0

beforeAll(() => {
  globalThis.fetch = (async () => {
    fetches += 1
    return new Response(JSON.stringify(TASKS), { status: 200 })
  }) as unknown as typeof fetch
})

beforeEach(() => {
  fetches = 0
  resetSearchCache()
  resetIndex()
})

describe('shared search index', () => {
  test('reuses one index and fetches the entries once across calls', async () => {
    const first = await loadIndex()
    const second = await loadIndex()
    expect(second).toBe(first)
    expect(fetches).toBe(1)
  })

  test('builds a fresh index after a reset', async () => {
    const first = await loadIndex()
    resetIndex()
    const second = await loadIndex()
    expect(second).not.toBe(first)
    expect(fetches).toBe(1)
  })
})
