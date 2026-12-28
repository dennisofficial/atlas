import { describe, expect, it } from 'bun:test'

import { initialSessionViewState, type PluginViewFold } from '@dltech/atlas-core'

import { decodeViewState, digestViewStateOf, encodeViewState } from '../src/session-view-codec'
import { sessionViewKeyFor } from '../src/session-view-key'
import { usableState } from '../src/session-view-ops'

const STATE = {
  ...initialSessionViewState,
  at: 3,
  failure: { failureHead: null, prepared: true, afterFailure: true },
}

const SEEN: PluginViewFold<number> = {
  name: 'seen',
  initial: 0,
  fold: (state, event) => (event.type === 'user-said' ? state + 1 : state),
}

const row = (args: { foldKey: string | null; state: unknown; atSeq?: number }) => ({
  sessionId: 'session-1',
  threadId: 'thread-1',
  atSeq: args.atSeq ?? STATE.at,
  foldKey: args.foldKey,
  state: JSON.stringify(args.state),
})

const KEY = sessionViewKeyFor([])

describe('session view codec', () => {
  it('round-trips the failure state', () => {
    expect(decodeViewState(encodeViewState(STATE))).toEqual(STATE)
  })

  it('rejects a state that carries no failure state', () => {
    const { failure: _dropped, ...oldShape } = STATE
    expect(decodeViewState(JSON.stringify(oldShape))).toBeUndefined()
  })

  it('rejects text that is not JSON', () => {
    expect(decodeViewState('x')).toBeUndefined()
  })

  it('empties the plugin views in the digest copy only', () => {
    const state = { ...STATE, pluginViews: { crew: { prose: 'kept' } } }
    const copy = JSON.parse(digestViewStateOf(encodeViewState(state)))

    expect(copy).toEqual({ ...state, pluginViews: {} })
    expect(decodeViewState(encodeViewState(state))?.pluginViews).toEqual({
      crew: { prose: 'kept' },
    })
  })

  it('keeps text it cannot read as the digest copy', () => {
    expect(digestViewStateOf('x')).toBe('x')
    expect(digestViewStateOf('{"at":3}')).toBe('{"at":3}')
  })
})

describe('a stored session view', () => {
  it('is reused when the running fold wrote it', () => {
    expect(usableState({ view: row({ foldKey: KEY, state: STATE }) })).toEqual(STATE)
  })

  it('is stale when it carries no fold key', () => {
    expect(usableState({ view: row({ foldKey: null, state: STATE }) })).toBeUndefined()
  })

  it('is stale when another fold wrote it', () => {
    expect(usableState({ view: row({ foldKey: 'another-fold', state: STATE }) })).toBeUndefined()
  })

  it('is stale when a plugin view joined the fold since it was written', () => {
    const view = row({ foldKey: KEY, state: STATE })
    expect(usableState({ view, pluginViews: [SEEN] })).toBeUndefined()
    expect(
      usableState({
        view: row({ foldKey: sessionViewKeyFor([SEEN]), state: STATE }),
        pluginViews: [SEEN],
      }),
    ).toEqual(STATE)
  })

  it('is stale when the state lags the row', () => {
    expect(usableState({ view: row({ foldKey: KEY, state: STATE, atSeq: 4 }) })).toBeUndefined()
  })

  it('is stale when the state is unreadable', () => {
    expect(usableState({ view: row({ foldKey: KEY, state: { at: 3 } }) })).toBeUndefined()
  })

  it('is absent when there is no row', () => {
    expect(usableState({ view: undefined })).toBeUndefined()
  })
})
