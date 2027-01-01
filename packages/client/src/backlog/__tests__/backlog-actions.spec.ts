import { EBacklogState } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { backlogActionsOf } from '../backlog-actions'
import { backlogEditOf } from '../backlog-draft'

describe('backlogActionsOf', () => {
  it('starts a session on an open item that nobody holds', () => {
    expect(backlogActionsOf({ state: EBacklogState.Found, sessionId: null })).toEqual({
      start: true,
      release: false,
      drop: true,
      reopen: false,
    })
  })

  it('releases a held item and does not start a second session on it', () => {
    expect(backlogActionsOf({ state: EBacklogState.InProgress, sessionId: 's1' })).toEqual({
      start: false,
      release: true,
      drop: true,
      reopen: false,
    })
  })

  it('takes over an item in review whose session is gone', () => {
    expect(backlogActionsOf({ state: EBacklogState.InReview, sessionId: null }).start).toBe(true)
  })

  it('does not start a session while a question is open', () => {
    expect(backlogActionsOf({ state: EBacklogState.NeedsDecision, sessionId: null }).start).toBe(
      false,
    )
  })

  it('only reopens a closed item', () => {
    for (const state of [EBacklogState.Shipped, EBacklogState.Dropped]) {
      expect(backlogActionsOf({ state, sessionId: null })).toEqual({
        start: false,
        release: false,
        drop: false,
        reopen: true,
      })
    }
  })
})

describe('backlogEditOf', () => {
  const before = { title: 'Title', problem: 'Problem', evidence: '', routineId: null }

  it('gives only the fields that changed', () => {
    expect(backlogEditOf({ before, after: { ...before, title: 'New', routineId: 'r1' } })).toEqual({
      title: 'New',
      routineId: 'r1',
    })
  })

  it('gives nothing when nothing changed', () => {
    expect(
      backlogEditOf({ before: { ...before, title: 'Title  ' }, after: before }),
    ).toBeUndefined()
  })

  it('keeps an emptied field', () => {
    expect(backlogEditOf({ before: { ...before, evidence: 'log' }, after: before })).toEqual({
      evidence: '',
    })
  })
})
