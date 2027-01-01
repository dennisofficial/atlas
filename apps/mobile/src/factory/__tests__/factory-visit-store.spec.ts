import { FACTORY_VISIT_GAP_MS } from '@dltech/atlas-client/factory'
import { describe, expect, it } from 'bun:test'

import { failingJsonStore, memoryJsonStore } from '../../storage/json-store'
import { recordFactoryVisit } from '../factory-visit-store'

const NOW = Date.parse('2027-01-01T12:00:00.000Z')

describe('what shipped since the last visit', () => {
  it('has no point in time on the first visit', async () => {
    expect(await recordFactoryVisit({ store: memoryJsonStore(), scope: 'p1', now: NOW })).toBeNull()
  })

  it('counts from the visit before this one', async () => {
    const store = memoryJsonStore()
    await recordFactoryVisit({ store, scope: 'p1', now: NOW })
    const later = NOW + FACTORY_VISIT_GAP_MS + 1
    expect(await recordFactoryVisit({ store, scope: 'p1', now: later })).toBe(
      new Date(NOW).toISOString(),
    )
  })

  it('keeps the point while one visit goes on', async () => {
    const store = memoryJsonStore()
    await recordFactoryVisit({ store, scope: 'p1', now: NOW })
    expect(await recordFactoryVisit({ store, scope: 'p1', now: NOW + 1000 })).toBeNull()
  })

  it('holds each page apart', async () => {
    const store = memoryJsonStore()
    await recordFactoryVisit({ store, scope: 'p1', now: NOW })
    const later = NOW + FACTORY_VISIT_GAP_MS + 1
    expect(await recordFactoryVisit({ store, scope: 'p2', now: later })).toBeNull()
  })

  it('goes on without a store that fails', async () => {
    const store = failingJsonStore()
    expect(await recordFactoryVisit({ store, scope: 'p1', now: NOW })).toBeNull()
  })
})
