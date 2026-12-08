import { Database } from 'bun:sqlite'
import { describe, expect, it } from 'bun:test'
import {
  EMPTY_PENDING,
  EMPTY_VISIBILITY,
  initialFailureMessage,
  initialSessionViewState,
} from '@dltech/atlas-core'
import type { QuickStopState } from '../../session/quick-stop-state'
import { SESSION_LOG_STRUCTURE_VERSION, type SessionLogSnapshot } from '../session-log'
import { clientViewKeyOf } from '../session-view-key'
import { createSqliteSessionLog } from '../sqlite-session-log'
import type { SqlValue, SqliteExecutor } from '../sqlite-executor'
import { headOf, mintEvents, userSaid } from './support'

const executorOf = (): SqliteExecutor => {
  const db = new Database(':memory:')
  return {
    execAsync: async (sql) => {
      db.exec(sql)
    },
    runAsync: async (sql, ...params) => {
      db.query(sql).run(...(params as SqlValue[]))
    },
    getAllAsync: async (sql, ...params) => db.query(sql).all(...(params as SqlValue[])),
    withTransactionAsync: async (run) => {
      db.exec('BEGIN')
      try {
        await run()
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
}

const setup = async () => {
  const db = executorOf()
  const log = createSqliteSessionLog({ db, createStoreId: () => 'store-1' })
  await log.prepare()
  return { log, db }
}

const snapshotAt = (args: {
  throughSeq: number
  cursorSeq?: number
  quickStops?: QuickStopState | undefined
}): SessionLogSnapshot => ({
  version: SESSION_LOG_STRUCTURE_VERSION,
  viewKey: clientViewKeyOf([]),
  cursor: { seq: args.cursorSeq ?? args.throughSeq, hash: 'h' },
  visibility: EMPTY_VISIBILITY,
  pending: EMPTY_PENDING,
  view: initialSessionViewState,
  failureMessage: initialFailureMessage,
  durable: [],
  commandLog: [],
  quickStops: args.quickStops,
  throughSeq: args.throughSeq,
  completeFrom: 1,
})

describe('the sqlite session log', () => {
  it('stores events one row per seq and reads ranges', async () => {
    const { log } = await setup()
    const events = mintEvents({ bodies: [userSaid('a'), userSaid('b'), userSaid('c')] })
    await log.appendPage({ sessionId: 's1', events, head: headOf(events) })

    expect(
      (await log.readRange({ sessionId: 's1', fromSeq: 2, toSeq: 3 })).map((e) => e.seq),
    ).toEqual([2, 3])
    expect((await log.readTail({ sessionId: 's1', count: 2 })).map((e) => e.seq)).toEqual([2, 3])
    expect((await log.readBefore({ sessionId: 's1', seq: 3, count: 5 })).map((e) => e.seq)).toEqual(
      [1, 2],
    )
  })

  it('round-trips a snapshot and resumes at the appended head', async () => {
    const { log } = await setup()
    const events = mintEvents({ bodies: [userSaid('a'), userSaid('b')] })
    await log.appendPage({ sessionId: 's1', events, head: headOf(events) })
    await log.saveSnapshot({ sessionId: 's1', snapshot: snapshotAt({ throughSeq: 1 }) })

    expect(await log.loadSnapshot('s1')).toEqual({
      ...snapshotAt({ throughSeq: 1 }),
      cursor: { seq: 2, hash: headOf(events).hash },
    })
  })

  it('keeps head-only sessions and their events when no snapshot exists', async () => {
    const { log } = await setup()
    const events = mintEvents({ bodies: [userSaid('a'), userSaid('b')] })
    await log.appendPage({ sessionId: 's1', events, head: headOf(events) })

    expect(await log.loadSnapshot('s1')).toBeUndefined()
    expect(await log.listSessions()).toEqual(['s1'])
    expect(await log.readTail({ sessionId: 's1', count: 2 })).toEqual(events)
  })

  it('round-trips the fold boundary separately from the cursor', async () => {
    const { log } = await setup()
    const snapshot = { ...snapshotAt({ throughSeq: 1 }), foldedThrough: 10 }
    await log.saveSnapshot({ sessionId: 's1', snapshot })
    expect(await log.loadSnapshot('s1')).toEqual(snapshot)
  })

  it('adds a fold boundary column without discarding an old snapshot', async () => {
    const { log, db } = await setup()
    await log.saveSnapshot({ sessionId: 's1', snapshot: snapshotAt({ throughSeq: 2 }) })
    await db.execAsync('ALTER TABLE session_log_snapshots DROP COLUMN folded_through')

    await log.prepare()
    await log.prepare()

    expect(await log.loadSnapshot('s1')).toEqual(snapshotAt({ throughSeq: 2 }))
    await log.saveSnapshot({
      sessionId: 's1',
      snapshot: { ...snapshotAt({ throughSeq: 2 }), foldedThrough: 10 },
    })
    expect((await log.loadSnapshot('s1'))?.foldedThrough).toBe(10)
  })

  it('round-trips the quick stops of a snapshot', async () => {
    const { log } = await setup()
    const events = mintEvents({ bodies: [userSaid('a'), userSaid('b')] })
    await log.appendPage({ sessionId: 's1', events, head: headOf(events) })
    const quickStops: QuickStopState = {
      clientIdByInbox: [[3, 'client-1']],
      candidates: [{ clientId: 'client-1', text: 'stop', attachments: [], seq: 2 }],
      lastTurnEndedSeq: 2,
      evidence: [],
    }
    await log.saveSnapshot({
      sessionId: 's1',
      snapshot: snapshotAt({ throughSeq: 2, quickStops }),
    })

    expect((await log.loadSnapshot('s1'))?.quickStops).toEqual(quickStops)
  })

  it('starts a fresh head after the session is deleted', async () => {
    const { log } = await setup()
    const first = mintEvents({ bodies: [userSaid('a'), userSaid('b'), userSaid('c')] })
    await log.appendPage({ sessionId: 's1', events: first, head: headOf(first) })
    await log.saveSnapshot({ sessionId: 's1', snapshot: snapshotAt({ throughSeq: 1 }) })

    await log.deleteSession('s1')
    const replacement = mintEvents({ bodies: [userSaid('r')] })
    await log.appendPage({ sessionId: 's1', events: replacement, head: headOf(replacement) })
    await log.saveSnapshot({ sessionId: 's1', snapshot: snapshotAt({ throughSeq: 1 }) })

    expect((await log.loadSnapshot('s1'))?.cursor).toEqual(headOf(replacement))
  })

  it('forgets a session of another structure version', async () => {
    const { log } = await setup()
    const events = mintEvents({ bodies: [userSaid('a')] })
    await log.appendPage({ sessionId: 's1', events, head: headOf(events) })
    await log.saveSnapshot({
      sessionId: 's1',
      snapshot: { ...snapshotAt({ throughSeq: 1 }), version: 1 },
    })

    expect(await log.loadSnapshot('s1')).toBeUndefined()
    expect(await log.listSessions()).toEqual([])
  })

  it('lists each session once and deletes only the one asked for', async () => {
    const { log } = await setup()
    const events = mintEvents({ bodies: [userSaid('a')] })
    await log.appendPage({ sessionId: 's1', events, head: headOf(events) })
    await log.appendPage({ sessionId: 's2', events, head: headOf(events) })
    await log.saveSnapshot({ sessionId: 's2', snapshot: snapshotAt({ throughSeq: 1 }) })

    expect([...(await log.listSessions())].sort()).toEqual(['s1', 's2'])

    await log.deleteSession('s1')
    expect(await log.readTail({ sessionId: 's1', count: 10 })).toEqual([])
    expect(await log.loadSnapshot('s2')).not.toBeUndefined()

    await log.clear()
    expect(await log.listSessions()).toEqual([])
  })

  it('creates the cache store id once and keeps it across a reopen and a clear', async () => {
    const db = executorOf()
    let minted = 0
    const createStoreId = () => `store-${++minted}`
    const first = createSqliteSessionLog({ db, createStoreId })
    await first.prepare()
    expect(await first.storeId?.()).toBe('store-1')
    await first.clear()
    const reopened = createSqliteSessionLog({ db, createStoreId })
    await reopened.prepare()
    expect(await reopened.storeId?.()).toBe('store-1')
    expect(minted).toBe(1)
  })
})
