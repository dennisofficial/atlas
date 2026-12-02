import { describe, expect, it } from 'bun:test'

import { heldByRotationOf } from '../rotation-hold'

describe('heldByRotationOf', () => {
  it('delivers everything while more than one sub-agent still runs', () => {
    const held = heldByRotationOf({ running: ['a', 'b'], delivering: ['a'] })
    expect([...held]).toEqual([])
  })

  it('holds the last running sub-agent, so its output lands after the rotation', () => {
    const held = heldByRotationOf({ running: ['b'], delivering: ['a', 'b'] })
    expect([...held]).toEqual(['b'])
  })

  it('holds every sub-agent delivery once the room is empty', () => {
    const held = heldByRotationOf({ running: [], delivering: ['a', 'b'] })
    expect([...held]).toEqual(['a', 'b'])
  })

  it('holds nothing when the pass delivers no sub-agent output', () => {
    expect([...heldByRotationOf({ running: [], delivering: [] })]).toEqual([])
  })
})
