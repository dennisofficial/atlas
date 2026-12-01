import { describe, expect, it } from 'bun:test'

import { closedDetailsCardOf, reconciledDetailsCardOf } from '../details-card-state'

describe('closedDetailsCardOf', () => {
  it('starts closed', () => {
    expect(closedDetailsCardOf('a')).toEqual({ open: false, sessionId: 'a' })
  })
})

describe('reconciledDetailsCardOf', () => {
  it('keeps an open card for the same session', () => {
    const state = { open: true, sessionId: 'a' }
    expect(reconciledDetailsCardOf({ state, sessionId: 'a', drawerCoversSession: false })).toBe(
      state,
    )
  })

  it('closes when the session changes', () => {
    const state = { open: true, sessionId: 'a' }
    expect(reconciledDetailsCardOf({ state, sessionId: 'b', drawerCoversSession: false })).toEqual({
      open: false,
      sessionId: 'b',
    })
  })

  it('closes when the sessions drawer opens over the session', () => {
    const state = { open: true, sessionId: 'a' }
    expect(reconciledDetailsCardOf({ state, sessionId: 'a', drawerCoversSession: true })).toEqual({
      open: false,
      sessionId: 'a',
    })
  })

  it('leaves a closed card alone while the drawer covers the session', () => {
    const state = { open: false, sessionId: 'a' }
    expect(reconciledDetailsCardOf({ state, sessionId: 'a', drawerCoversSession: true })).toBe(
      state,
    )
  })
})
