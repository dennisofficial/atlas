import { describe, expect, it } from 'bun:test'
import { z } from 'zod'

import { memoryBackedKv, memorySyncKv, type SyncKv } from '../sync-kv'
import { warmCacheOf } from '../warm-cache'

const namesSchema = z.array(z.string())

const cacheOf = (kv: SyncKv) => warmCacheOf({ kv, key: 'names', schema: namesSchema })

describe('warmCacheOf', () => {
  it('reads nothing from a cold store', () => {
    expect(cacheOf(memorySyncKv()).read()).toBeUndefined()
  })

  it('reads back what an earlier launch wrote', () => {
    const kv = memorySyncKv()
    cacheOf(kv).write(['a', 'b'])
    expect(cacheOf(kv).read()).toEqual(['a', 'b'])
  })

  it('replaces the stored value on the next write', () => {
    const kv = memorySyncKv()
    const cache = cacheOf(kv)
    cache.write(['stale'])
    cache.write(['fresh'])
    expect(cacheOf(kv).read()).toEqual(['fresh'])
  })

  it('ignores a value that is not valid JSON', () => {
    const kv = memorySyncKv()
    kv.set({ key: 'names', value: '{oops' })
    expect(cacheOf(kv).read()).toBeUndefined()
  })

  it('ignores a value that no longer matches the schema', () => {
    const kv = memorySyncKv()
    kv.set({ key: 'names', value: JSON.stringify([1, 2]) })
    expect(cacheOf(kv).read()).toBeUndefined()
  })
})

describe('memoryBackedKv', () => {
  const countingBacking = () => {
    const writes: string[] = []
    const stored = new Map<string, string>()
    const backing: SyncKv = {
      get: (key) => stored.get(key) ?? null,
      set: ({ key, value }) => {
        writes.push(value)
        stored.set(key, value)
      },
      clear: () => stored.clear(),
    }
    return { backing, writes, stored }
  }

  it('reads a value that the backing store has not finished writing', () => {
    const slow: SyncKv = { get: () => null, set: () => undefined, clear: () => undefined }
    const kv = memoryBackedKv(slow)
    kv.set({ key: 'k', value: 'v' })
    expect(kv.get('k')).toBe('v')
  })

  it('reads the persisted value on first read', () => {
    const { backing, stored } = countingBacking()
    stored.set('k', 'persisted')
    expect(memoryBackedKv(backing).get('k')).toBe('persisted')
  })

  it('skips writing a value that has not changed', () => {
    const { backing, writes } = countingBacking()
    const kv = memoryBackedKv(backing)
    kv.set({ key: 'k', value: 'v' })
    kv.set({ key: 'k', value: 'v' })
    kv.set({ key: 'k', value: 'w' })
    expect(writes).toEqual(['v', 'w'])
  })

  it('forgets held and persisted values on clear', () => {
    const { backing, stored } = countingBacking()
    const kv = memoryBackedKv(backing)
    kv.set({ key: 'k', value: 'v' })
    kv.clear()
    expect(kv.get('k')).toBeNull()
    expect(stored.size).toBe(0)
  })

  it('writes again after a clear even if the value matches the cleared one', () => {
    const { backing, writes } = countingBacking()
    const kv = memoryBackedKv(backing)
    kv.set({ key: 'k', value: 'v' })
    kv.clear()
    kv.set({ key: 'k', value: 'v' })
    expect(writes).toEqual(['v', 'v'])
  })
})
