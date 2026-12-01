import { describe, expect, it } from 'bun:test'

import { createShellTailsStore } from '../background-tails-store'

describe('createShellTailsStore', () => {
  it('serves the published tail of a shell', () => {
    const store = createShellTailsStore()
    store.publish({ sessionId: 'a', tails: { sh_1: 'out' } })
    expect(store.tailOf({ sessionId: 'a', shellId: 'sh_1' })).toBe('out')
    expect(store.tailOf({ sessionId: 'b', shellId: 'sh_1' })).toBeUndefined()
  })

  it('notifies on a new publish and not on the same tails', () => {
    const store = createShellTailsStore()
    const calls: number[] = []
    store.subscribe(() => calls.push(1))
    const tails = { sh_1: 'out' }
    store.publish({ sessionId: 'a', tails })
    store.publish({ sessionId: 'a', tails })
    expect(calls).toHaveLength(1)
  })

  it('clears a session and stops notifying an unsubscribed listener', () => {
    const store = createShellTailsStore()
    const calls: number[] = []
    const unsubscribe = store.subscribe(() => calls.push(1))
    store.publish({ sessionId: 'a', tails: { sh_1: 'out' } })
    store.clear('a')
    expect(store.tailOf({ sessionId: 'a', shellId: 'sh_1' })).toBeUndefined()
    unsubscribe()
    store.publish({ sessionId: 'a', tails: { sh_1: 'more' } })
    expect(calls).toHaveLength(2)
  })
})
