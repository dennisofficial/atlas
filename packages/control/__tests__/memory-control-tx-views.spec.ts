import { beforeEach, describe, expect, it } from 'bun:test'

import {
  chainHash,
  EInputKind,
  ETurnEndedBy,
  ETurnOutcome,
  toThreadId,
  type InboxEntry,
  type RecordEventBody,
  type ThreadId,
} from '@dltech/atlas-core'

import { ControlPlane } from '../src/control-plane'
import type { ControlTx } from '../src/port'
import { toStoredEvent } from '../src/stored-event'
import { mint, SESSION, T0, THREAD, USER } from '../src/testing/conformance/support'
import { prStateOf } from '../src/testing/conformance/conformance-views.fixture'
import { InMemoryControlStore } from '../src/testing/memory'

const QUEUED_AT = '2026-11-02T13:00:00.000Z'
const HOST = 7
const VIEW = { sessionId: SESSION, threadId: THREAD, atSeq: 0, foldKey: null, state: '{}' }

const messageOf = (inboxId: number): InboxEntry => ({
  sessionId: SESSION,
  inboxId,
  kind: EInputKind.Message,
  payload: '{"text":"hi"}',
  postedAt: QUEUED_AT,
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
})

const turnEnded = (turnId: string): RecordEventBody => ({
  type: 'turn-ended',
  turnId,
  outcome: ETurnOutcome.Completed,
  by: ETurnEndedBy.Agent,
})

const TURNS = mint({ epoch: 1, bodies: [turnEnded('turn-1'), turnEnded('turn-2')] }).map((event) =>
  toStoredEvent({ event, hash: chainHash(event) }),
)

const holdSession = async (tx: ControlTx): Promise<void> => {
  const lease = await tx.readLease(SESSION)
  if (lease === undefined) throw new Error('a created session has a lease')
  const held = await tx.writeLease({
    lease: { ...lease, holderHostId: HOST },
    expectedEpoch: lease.epoch,
  })
  expect(held).toBe(true)
}

describe('memory control tx reads', () => {
  let store: InMemoryControlStore

  const inTx = <T>(work: (tx: ControlTx) => Promise<T>): Promise<T> => store.transact(work)

  const createSession = (sessionId: string, mainThreadId: string) =>
    new ControlPlane({ store, clock: () => T0 }).createSession({
      sessionId,
      userId: USER,
      projectId: 'project-1',
      mainThreadId,
    })

  beforeEach(async () => {
    store = new InMemoryControlStore({ clock: () => T0 })
    await createSession(SESSION, THREAD)
  })

  it('answers lease reads with copies and skips a missing session', async () => {
    await createSession('session-2', 'thread-2')
    await inTx(async (tx) => {
      await holdSession(tx)
      const held = await tx.readLease(SESSION)
      if (held !== undefined) held.holderHostId = 99
      for (const copy of await tx.readLeases([SESSION])) copy.holderHostId = 99

      expect((await tx.lockLease(SESSION))?.holderHostId).toBe(HOST)
      expect((await tx.shareLease(SESSION))?.holderHostId).toBe(HOST)
      expect(await tx.readLease('missing')).toBeUndefined()
      const many = await tx.readLeases(['session-2', 'missing', SESSION])
      expect(many.map((row) => row.sessionId)).toEqual(['session-2', SESSION])
      const byHost = await tx.leasesHeldBy({ hostId: HOST, limit: 5 })
      expect(byHost.map((row) => row.sessionId)).toEqual([SESSION])
    })
  })

  it('reads host presence as it is now, also inside an open transaction', async () => {
    await inTx(async (tx) => {
      expect(await tx.hostPresent(HOST)).toBe(false)
      store.markHostPresent(HOST)
      expect(await tx.hostPresent(HOST)).toBe(true)
      expect(await tx.hostsPresent([HOST, 8])).toEqual(new Set([HOST]))
    })
  })

  it('assembles the digest views of a session', async () => {
    store.setPrState(prStateOf({ number: 7, state: 'open', updatedAt: T0 }))
    await inTx(async (tx) => {
      await holdSession(tx)
      await tx.writeSessionView(VIEW)
      await tx.insertInboxEntry(messageOf(41))
      await tx.insertSessionPullRequests([{ sessionId: SESSION, repo: 'acme/app', number: 7 }])

      const asked = { sessionIds: [SESSION, 'missing'], threadIds: [THREAD, 'missing'] }
      const read = await tx.readDigestViews(asked)
      expect(read.threads.map((row) => row.threadId)).toEqual([THREAD])
      expect(read.views).toEqual([VIEW])
      expect(read.leases.map((row) => row.sessionId)).toEqual([SESSION])
      expect(read.liveSessionIds).toEqual(new Set())
      expect(read.queuedSince).toEqual(new Map([[SESSION, QUEUED_AT]]))
      expect(read.pullRequests.map((row) => row.number)).toEqual([7])

      store.markHostPresent(HOST)
      expect((await tx.readDigestViews(asked)).liveSessionIds).toEqual(new Set([SESSION]))
    })
  })

  it('reads the mark-read facts and views until the session is deleted', async () => {
    await inTx(async (tx) => {
      expect(await tx.readMarkReadFacts(SESSION)).toEqual({
        mainThreadId: THREAD,
        readSeq: null,
        lastTurnSeq: null,
      })
      const empty = await tx.readMarkReadViews(SESSION)
      expect(empty).toMatchObject({ live: false, queuedSince: null })
      expect(empty?.view).toBeUndefined()

      await holdSession(tx)
      store.markHostPresent(HOST)
      await tx.writeSessionView(VIEW)
      await tx.insertInboxEntry(messageOf(41))
      await tx.insertEvents(TURNS)
      await tx.setSessionReadSeq({ sessionId: SESSION, seq: 1 })

      const facts = { mainThreadId: THREAD, readSeq: 1, lastTurnSeq: 2 }
      expect(await tx.readMarkReadFacts(SESSION)).toEqual(facts)
      const full = await tx.readMarkReadViews(SESSION)
      expect(full).toMatchObject({ facts, view: VIEW, live: true, queuedSince: QUEUED_AT })
      expect(full?.thread?.threadId).toBe(THREAD)
      expect(await tx.readMarkReadViews('missing')).toBeUndefined()
    })
    store.softDeleteSession(SESSION)
    await inTx(async (tx) => {
      expect(await tx.readMarkReadFacts(SESSION)).toBeUndefined()
      expect(await tx.readMarkReadViews(SESSION)).toBeUndefined()
    })
  })

  it('reads threads in the asked order and an event cursor by sequence', async () => {
    const extra = { threadId: 'thread-extra', sessionId: SESSION, visibility: 'visible', at: T0 }
    await inTx(async (tx) => {
      await tx.createThread(extra)
      await tx.ensureThread(extra)
      await expect(tx.createThread(extra)).rejects.toThrow('thread exists')
      const many = await tx.readThreads(['thread-extra', 'missing', THREAD])
      expect(many.map((row) => row.threadId)).toEqual(['thread-extra', THREAD])
      expect((await tx.lockThread('thread-extra'))?.threadId).toBe('thread-extra')
      expect(await tx.lockThread('missing')).toBeUndefined()

      await tx.insertEvents(TURNS)
      const [, second] = TURNS
      expect(await tx.readEventCursor({ threadId: THREAD, seq: 2 })).toEqual({
        seq: 2,
        hash: second!.hash,
      })
      expect(await tx.readEventCursor({ threadId: THREAD, seq: 3 })).toBeUndefined()
      expect(await tx.readEventCursor({ threadId: 'missing', seq: 1 })).toBeUndefined()
    })
  })

  it('reads the inbox of one thread and the threads that still have input', async () => {
    const child = toThreadId('thread-child')
    await inTx(async (tx) => {
      await tx.insertInboxEntry(messageOf(41))
      await tx.insertInboxEntry({ ...messageOf(42), threadId: child })
      const idsOf = async (forThread: ThreadId | null) => {
        const read = { sessionId: SESSION, afterId: 0, limit: 5, forThread }
        return (await tx.readInboxEntries(read)).map((entry) => entry.inboxId)
      }
      expect(await idsOf(null)).toEqual([41])
      expect(await idsOf(child)).toEqual([42])
      expect(await tx.queuedThreadIds({ sessionId: SESSION })).toEqual(['thread-child'])
      expect(await tx.markInboxConsumed({ sessionId: SESSION, inboxId: 42, seq: 1 })).toBe(true)
      expect(await tx.queuedThreadIds({ sessionId: SESSION })).toEqual([])
    })
  })
})
