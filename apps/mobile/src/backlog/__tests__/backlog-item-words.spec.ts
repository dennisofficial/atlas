import { EBacklogSessionRole } from '@dltech/atlas-client/backlog'
import { EBacklogActor, EBacklogEntryKind, EBacklogState } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import {
  dropInputOf,
  historyRowsOf,
  holderLineOf,
  reopenInputOf,
  sessionRolesLineOf,
  TALK_IN_SESSION_LABEL,
  TALK_LABEL,
  talkLabelOf,
} from '../item/backlog-item-words'
import { itemOf } from './backlog-fixtures'

const key = { projectId: 'p1', number: 1 }

describe('the words and inputs of one item', () => {
  it('talks in a session when the item has one, and starts one otherwise', () => {
    expect(talkLabelOf(itemOf())).toBe(TALK_LABEL)
    const found = { sessionId: 'ses_1', title: 'Sweep' }
    expect(talkLabelOf(itemOf({ sessions: { found, asked: null, worked: null } }))).toBe(
      TALK_IN_SESSION_LABEL,
    )
  })

  it('names who holds the item', () => {
    expect(holderLineOf(itemOf())).toBe('No session')
    expect(holderLineOf(itemOf({ sessionId: 'ses_1' }))).toBe('Untitled session')
    expect(holderLineOf(itemOf({ sessionId: 'ses_1', holderTitle: 'Fix it' }))).toBe('Fix it')
  })

  it('joins the roles of one session', () => {
    expect(sessionRolesLineOf([EBacklogSessionRole.Worked, EBacklogSessionRole.Found])).toBe(
      'Worked on it · Found it',
    )
  })

  it('shows the newest history first', () => {
    const entry = {
      kind: EBacklogEntryKind.Added,
      actor: EBacklogActor.Operator,
      sessionId: null,
      sessionTitle: null,
      note: null,
      at: '2026-12-01T00:00:00.000Z',
    }
    const dropped = { ...entry, kind: EBacklogEntryKind.Dropped, note: 'Not worth it' }
    expect(historyRowsOf([entry, dropped]).map((row) => `${row.actor} ${row.text}`)).toEqual([
      'You dropped it: Not worth it',
      'You added the item',
    ])
  })

  it('drops with a reason and never without one', () => {
    expect(dropInputOf({ key, reason: '   ' })).toBeUndefined()
    expect(dropInputOf({ key, reason: ' Duplicate ' })).toEqual({
      ...key,
      to: { state: EBacklogState.Dropped, reason: 'Duplicate' },
    })
  })

  it('reopens into the found state', () => {
    expect(reopenInputOf(key)).toEqual({ ...key, to: { state: EBacklogState.Found } })
  })
})
