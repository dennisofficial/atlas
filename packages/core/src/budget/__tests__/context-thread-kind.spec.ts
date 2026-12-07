import { describe, expect, it } from 'bun:test'

import { EContextThreadKind, sessionThreadKindOf } from '../context-thread-kind'

describe('sessionThreadKindOf', () => {
  it('is top-level for a session nobody spawned', () => {
    expect(sessionThreadKindOf({ spawnedBySessionId: null, nested: false, routineId: null })).toBe(
      EContextThreadKind.TopLevel,
    )
  })

  it('is a teammate for a nested spawned session', () => {
    expect(
      sessionThreadKindOf({ spawnedBySessionId: 'ses_1', nested: true, routineId: null }),
    ).toBe(EContextThreadKind.Teammate)
  })

  it('is spawned for a session spawned outside the tree', () => {
    expect(
      sessionThreadKindOf({ spawnedBySessionId: 'ses_1', nested: false, routineId: null }),
    ).toBe(EContextThreadKind.Spawned)
  })

  it('is a routine whenever a routine owns it', () => {
    expect(
      sessionThreadKindOf({ spawnedBySessionId: 'ses_1', nested: true, routineId: 'rtn_1' }),
    ).toBe(EContextThreadKind.Routine)
    expect(
      sessionThreadKindOf({ spawnedBySessionId: null, nested: false, routineId: 'rtn_1' }),
    ).toBe(EContextThreadKind.Routine)
  })
})
