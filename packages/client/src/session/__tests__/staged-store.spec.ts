import { describe, expect, it } from 'bun:test'

import { ESendState, type StagedInput } from '../../stream/outgoing-messages'
import { createStagedStore } from '../staged-store'

const storeOf = () => createStagedStore<StagedInput & { text: string }>()

const SESSION = 'ses-1'

describe('the staged store', () => {
  it('keeps the sent client id after the message settles', () => {
    const store = storeOf()
    store.stage({ sessionId: SESSION, message: { clientId: 'c1', text: 'hello' } })
    store.settle({ sessionId: SESSION, clientIds: new Set(['c1']) })

    expect(store.stagedOf(SESSION)).toEqual([])
    expect(store.sentClientIdsOf(SESSION)).toEqual(['c1'])
  })

  it('keeps each session apart', () => {
    const store = storeOf()
    store.stage({ sessionId: SESSION, message: { clientId: 'c1', text: 'hello' } })
    store.rememberHandledQuickStops({ sessionId: SESSION, rewindEventIds: ['evt-1'] })

    expect(store.stagedOf('ses-2')).toEqual([])
    expect(store.sentClientIdsOf('ses-2')).toEqual([])
    expect(store.handledQuickStopsOf('ses-2').size).toBe(0)
  })

  it('adds up the handled quick stops of a session', () => {
    const store = storeOf()
    store.rememberHandledQuickStops({ sessionId: SESSION, rewindEventIds: ['evt-1'] })
    store.rememberHandledQuickStops({ sessionId: SESSION, rewindEventIds: ['evt-2'] })

    expect([...store.handledQuickStopsOf(SESSION)]).toEqual(['evt-1', 'evt-2'])
  })

  it('marks the send state of a staged message only', () => {
    const store = storeOf()
    store.stage({ sessionId: SESSION, message: { clientId: 'c1', text: 'hello' } })
    store.markSendState({ sessionId: SESSION, clientId: 'c1', sendState: ESendState.Failed })
    store.markSendState({ sessionId: SESSION, clientId: 'c2', sendState: ESendState.Failed })

    expect(store.stagedOf(SESSION)).toEqual([
      { clientId: 'c1', text: 'hello', sendState: ESendState.Failed },
    ])
  })

  it('tells a listener about its own session until it unsubscribes', () => {
    const store = storeOf()
    let calls = 0
    const unsubscribe = store.subscribe({ sessionId: SESSION, listener: () => (calls += 1) })
    store.stage({ sessionId: SESSION, message: { clientId: 'c1', text: 'hello' } })
    store.stage({ sessionId: 'ses-2', message: { clientId: 'c2', text: 'hello' } })
    expect(calls).toBe(1)

    unsubscribe()
    store.settle({ sessionId: SESSION, clientIds: new Set(['c1']) })
    expect(calls).toBe(1)
  })

  it('hands out the same snapshot until something changes', () => {
    const store = storeOf()
    expect(store.stagedOf(SESSION)).toBe(store.stagedOf(SESSION))
    store.stage({ sessionId: SESSION, message: { clientId: 'c1', text: 'hello' } })
    const staged = store.stagedOf(SESSION)
    store.settle({ sessionId: SESSION, clientIds: new Set(['unknown']) })
    expect(store.stagedOf(SESSION)).toBe(staged)
  })
})
