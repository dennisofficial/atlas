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
    expect(reconciledDetailsCardOf({ state, sessionId: 'a', drawerOpen: false })).toBe(state)
  })

  it('closes when the session changes', () => {
    const state = { open: true, sessionId: 'a' }
    expect(reconciledDetailsCardOf({ state, sessionId: 'b', drawerOpen: false })).toEqual({
      open: false,
      sessionId: 'b',
    })
  })

  it('closes when the sessions drawer opens', () => {
    const state = { open: true, sessionId: 'a' }
    expect(reconciledDetailsCardOf({ state, sessionId: 'a', drawerOpen: true })).toEqual({
      open: false,
      sessionId: 'a',
    })
  })

  it('leaves a closed card alone while the drawer is open', () => {
    const state = { open: false, sessionId: 'a' }
    expect(reconciledDetailsCardOf({ state, sessionId: 'a', drawerOpen: true })).toBe(state)
  })
})
