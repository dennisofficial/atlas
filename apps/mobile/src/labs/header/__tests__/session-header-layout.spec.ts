import { describe, expect, it } from 'bun:test'

import { memorySyncKv } from '../../../storage/sync-kv'
import {
  createSessionHeaderLayoutStore,
  ESessionHeaderLayout,
  SESSION_HEADER_LAYOUT_KEY,
  sessionHeaderLayoutOf,
  sessionHeaderLayouts,
} from '../session-header-layout'

describe('createSessionHeaderLayoutStore', () => {
  it('starts on the measured layout', () => {
    expect(createSessionHeaderLayoutStore({ kv: memorySyncKv() }).get()).toBe(
      ESessionHeaderLayout.Measured,
    )
  })

  it('keeps the chosen layout across a relaunch', () => {
    const kv = memorySyncKv()
    createSessionHeaderLayoutStore({ kv }).set(ESessionHeaderLayout.Measured)
    expect(createSessionHeaderLayoutStore({ kv }).get()).toBe(ESessionHeaderLayout.Measured)
  })

  it('reads an unknown stored value as the measured layout', () => {
    const kv = memorySyncKv()
    kv.set({ key: SESSION_HEADER_LAYOUT_KEY, value: 'sideways' })
    expect(createSessionHeaderLayoutStore({ kv }).get()).toBe(ESessionHeaderLayout.Measured)
  })

  it('notifies subscribers that a layout changed', () => {
    const store = createSessionHeaderLayoutStore({ kv: memorySyncKv() })
    let calls = 0
    const unsubscribe = store.subscribe(() => {
      calls += 1
    })
    store.set(ESessionHeaderLayout.Inline)
    unsubscribe()
    store.set(ESessionHeaderLayout.Native)
    expect(calls).toBe(1)
  })
})

describe('sessionHeaderLayoutOf', () => {
  it('resolves every layout', () => {
    expect(sessionHeaderLayouts).toEqual([
      ESessionHeaderLayout.Native,
      ESessionHeaderLayout.Inline,
      ESessionHeaderLayout.Stretched,
      ESessionHeaderLayout.Measured,
    ])
    for (const layout of sessionHeaderLayouts) expect(sessionHeaderLayoutOf(layout)).toBe(layout)
  })

  it('reads nothing stored as the measured layout', () => {
    expect(sessionHeaderLayoutOf(null)).toBe(ESessionHeaderLayout.Measured)
  })
})
