import { describe, expect, it, mock } from 'bun:test'

import { memorySyncKv } from '../sync-kv'

const kv = memorySyncKv()
const resets: string[] = []

mock.module('../device-sync-kv', () => ({ deviceSyncKv: () => kv }))
mock.module('../../thread/session/warm-session-rows', () => ({
  warmSessionRowsOf: () => undefined,
  resetWarmSessionRows: () => resets.push('rows'),
}))

const { clearWarmCaches } = await import('../clear-warm-caches')

describe('clearWarmCaches', () => {
  it('empties the warm kv store and resets held session rows', () => {
    kv.set({ key: 'session-rows:u1', value: '[]' })
    kv.set({ key: 'models:u1', value: '{}' })
    clearWarmCaches()
    expect(kv.get('session-rows:u1')).toBeNull()
    expect(kv.get('models:u1')).toBeNull()
    expect(resets).toEqual(['rows'])
  })
})
