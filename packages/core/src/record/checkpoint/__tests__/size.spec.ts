import { describe, expect, it } from 'bun:test'

import { encodeHostState } from '../codec'
import { foldHostState, initialHostState } from '../host-state'
import { windowFloorOf } from '../plan'
import { orthoShapedLog } from './log-corpus-ortho'

describe('the size of a folded Ortho-shaped log', () => {
  const log = orthoShapedLog()
  const state = foldHostState({ state: initialHostState, events: log })

  it('is a log of about 20,000 events', () => {
    expect(log.length).toBeGreaterThan(20_000)
  })

  it('encodes to less than 256 KiB', () => {
    const encoded = encodeHostState(state)
    expect('oversize' in encoded).toBe(false)
    expect(encoded.bytes).toBeLessThan(256 * 1024)
  })

  it('keeps no resource body and no closed call in the state', () => {
    const encoded = encodeHostState(state)
    if ('oversize' in encoded) throw new Error('oversize')
    expect(encoded.json.includes('fp-1"')).toBe(false)
    expect(state.book.dispatched.size).toBeLessThan(3)
    expect(state.loop.state.pending.length).toBeLessThan(3)
  })

  it('floors the window above the start of the log', () => {
    expect(windowFloorOf(state)).toBeGreaterThan(1)
  })
})
