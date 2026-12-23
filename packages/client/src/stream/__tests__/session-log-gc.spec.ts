import { describe, expect, it } from 'bun:test'
import { initialFailureMessage, initialSessionViewState } from '@dltech/atlas-core'

import { memorySessionLog } from '../session-log'
import { threadLogKeyOf } from '../thread-log-key'
import {
  ARCHIVE_GC_GRACE_MS,
  gcSessionLog,
  planArchiveGc,
  sessionLogDeletionsOf,
} from '../session-log-gc'

describe('session log garbage collection', () => {
  it('deletes archived sessions only', () => {
    expect(
      sessionLogDeletionsOf({
        cached: ['live', 'archived'],
        sessions: [
          { sessionId: 'live', archived: false },
          { sessionId: 'archived', archived: true },
        ],
      }),
    ).toEqual(['archived'])
  })

  it('keeps sessions that fall outside the limited session list', () => {
    expect(
      sessionLogDeletionsOf({
        cached: ['newest', 'older-than-the-list-limit'],
        sessions: [{ sessionId: 'newest', archived: false }],
      }),
    ).toEqual([])
  })

  it('keeps every cached session that is still live', () => {
    expect(
      sessionLogDeletionsOf({
        cached: ['one', 'two'],
        sessions: [
          { sessionId: 'one', archived: false },
          { sessionId: 'two', archived: false },
        ],
      }),
    ).toEqual([])
  })

  it('deletes the sub-agent threads of an archived session with it', () => {
    const live = threadLogKeyOf({ sessionId: 'live', threadId: 'agent' })
    const archived = threadLogKeyOf({ sessionId: 'archived', threadId: 'agent' })
    expect(
      sessionLogDeletionsOf({
        cached: [live, archived],
        sessions: [
          { sessionId: 'live', archived: false },
          { sessionId: 'archived', archived: true },
        ],
      }),
    ).toEqual([archived])
  })

  it('deletes the caches the reconciliation names', async () => {
    const log = memorySessionLog()
    await log.saveSnapshot({ sessionId: 'keep', snapshot: snapshotOf() })
    await log.saveSnapshot({ sessionId: 'drop', snapshot: snapshotOf() })

    await gcSessionLog({
      log,
      sessions: [
        { sessionId: 'keep', archived: false },
        { sessionId: 'drop', archived: true },
      ],
    })

    expect(await log.listSessions()).toEqual(['keep'])
  })
})

describe('the archive gc planner', () => {
  const T0 = 1_000_000_000_000

  it('marks a first archive without deleting it', () => {
    expect(
      planArchiveGc({
        cached: ['s1'],
        sessions: [{ sessionId: 's1', archived: true }],
        markers: {},
        now: T0,
      }),
    ).toEqual({ deletions: [], markers: { s1: T0 } })
  })

  it('deletes a marked session once the grace window has passed', () => {
    expect(
      planArchiveGc({
        cached: ['s1'],
        sessions: [],
        markers: { s1: T0 },
        now: T0 + ARCHIVE_GC_GRACE_MS,
      }),
    ).toEqual({ deletions: ['s1'], markers: {} })
  })

  it('cancels the marker and keeps the row when it is active again', () => {
    expect(
      planArchiveGc({
        cached: ['s1'],
        sessions: [{ sessionId: 's1', archived: false }],
        markers: { s1: T0 },
        now: T0 + ARCHIVE_GC_GRACE_MS * 2,
      }),
    ).toEqual({ deletions: [], markers: {} })
  })
})

const snapshotOf = () => ({
  version: 3,
  viewKey: '',
  cursor: { seq: 1, hash: 'h' },
  visibility: { spans: [] },
  pending: { pending: [] },
  view: initialSessionViewState,
  failureMessage: initialFailureMessage,
  durable: [],
  commandLog: [],
  throughSeq: 1,
  completeFrom: 1,
})
