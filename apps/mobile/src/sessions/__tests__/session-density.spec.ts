import { describe, expect, it } from 'bun:test'
import { ESidebarDensity } from '@dltech/atlas-client/stream'

import { memorySyncKv } from '../../storage/sync-kv'
import {
  createSessionDensityStore,
  nextSessionDensityOf,
  SESSION_DENSITY_KEY,
} from '../session-density'

describe('createSessionDensityStore', () => {
  it('starts comfortable on a new device', () => {
    expect(createSessionDensityStore({ kv: memorySyncKv() }).get()).toBe(
      ESidebarDensity.Comfortable,
    )
  })

  it('keeps compact rows across a relaunch', () => {
    const kv = memorySyncKv()
    createSessionDensityStore({ kv }).set(ESidebarDensity.Compact)
    expect(createSessionDensityStore({ kv }).get()).toBe(ESidebarDensity.Compact)
  })

  it('reads an unknown stored value as comfortable', () => {
    const kv = memorySyncKv()
    kv.set({ key: SESSION_DENSITY_KEY, value: 'dense' })
    expect(createSessionDensityStore({ kv }).get()).toBe(ESidebarDensity.Comfortable)
  })

  it('tells every open list when the density changes, and only then', () => {
    const store = createSessionDensityStore({ kv: memorySyncKv() })
    let calls = 0
    const unsubscribe = store.subscribe(() => {
      calls += 1
    })
    store.set(ESidebarDensity.Comfortable)
    expect(calls).toBe(0)
    store.set(ESidebarDensity.Compact)
    expect(calls).toBe(1)
    unsubscribe()
    store.set(ESidebarDensity.Comfortable)
    expect(calls).toBe(1)
  })
})

describe('nextSessionDensityOf', () => {
  it('switches between the two densities', () => {
    expect(nextSessionDensityOf(ESidebarDensity.Comfortable)).toBe(ESidebarDensity.Compact)
    expect(nextSessionDensityOf(ESidebarDensity.Compact)).toBe(ESidebarDensity.Comfortable)
  })
})
