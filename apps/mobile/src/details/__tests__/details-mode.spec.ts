import { describe, expect, it } from 'bun:test'

import { memorySyncKv } from '../../storage/sync-kv'
import {
  createDetailsModeStore,
  DETAILS_NAVIGATION_KEY,
  detailsNavigationOf,
  EDetailsNavigation,
} from '../details-mode'

describe('detailsNavigationOf', () => {
  it('reads both modes', () => {
    expect(detailsNavigationOf('in-card')).toBe(EDetailsNavigation.InCard)
    expect(detailsNavigationOf('native')).toBe(EDetailsNavigation.Native)
  })

  it('falls back to in card for nothing or an unknown value', () => {
    expect(detailsNavigationOf(null)).toBe(EDetailsNavigation.InCard)
    expect(detailsNavigationOf('sheet')).toBe(EDetailsNavigation.InCard)
  })
})

describe('createDetailsModeStore', () => {
  it('starts in card', () => {
    expect(createDetailsModeStore({ kv: memorySyncKv() }).get()).toBe(EDetailsNavigation.InCard)
  })

  it('persists the chosen mode in the device store', () => {
    const kv = memorySyncKv()
    createDetailsModeStore({ kv }).set(EDetailsNavigation.Native)
    expect(kv.get(DETAILS_NAVIGATION_KEY)).toBe('native')
    expect(createDetailsModeStore({ kv }).get()).toBe(EDetailsNavigation.Native)
  })

  it('notifies on a change and not on the same mode', () => {
    const store = createDetailsModeStore({ kv: memorySyncKv() })
    const calls: number[] = []
    const unsubscribe = store.subscribe(() => calls.push(1))
    store.set(EDetailsNavigation.Native)
    store.set(EDetailsNavigation.Native)
    unsubscribe()
    store.set(EDetailsNavigation.InCard)
    expect(calls).toEqual([1])
  })
})
