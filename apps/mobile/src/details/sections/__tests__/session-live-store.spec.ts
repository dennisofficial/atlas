import { describe, expect, it } from 'bun:test'

import { createSessionLiveStore } from '../session-live-store'

describe('createSessionLiveStore', () => {
  it('serves the published value of each session', () => {
    const store = createSessionLiveStore<string>()
    store.publish({ sessionId: 'a', value: 'one' })
    expect(store.valueOf('a')).toBe('one')
    expect(store.valueOf('b')).toBeUndefined()
  })

  it('notifies on a new value and not on the same one', () => {
    const store = createSessionLiveStore<{ n: number }>()
    const calls: number[] = []
    store.subscribe(() => calls.push(1))
    const value = { n: 1 }
    store.publish({ sessionId: 'a', value })
    store.publish({ sessionId: 'a', value })
    store.publish({ sessionId: 'a', value: { n: 1 } })
    expect(calls).toHaveLength(2)
  })

  it('clears a session once and stops notifying an unsubscribed listener', () => {
    const store = createSessionLiveStore<string>()
    const calls: number[] = []
    const unsubscribe = store.subscribe(() => calls.push(1))
    store.publish({ sessionId: 'a', value: 'one' })
    store.clear('a')
    store.clear('a')
    expect(store.valueOf('a')).toBeUndefined()
    expect(calls).toHaveLength(2)
    unsubscribe()
    store.publish({ sessionId: 'a', value: 'two' })
    expect(calls).toHaveLength(2)
  })
})
