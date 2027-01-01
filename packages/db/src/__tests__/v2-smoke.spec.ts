import { describe, expect, it } from 'bun:test'
import { useTestDatabase } from '../testing'

const NOW = new Date('2026-11-02T00:00:00.000Z')
const NUL_ESCAPE = String.raw`{"text":"a\u0000b","lone":"\ud800","pair":"\ud83d\ude00"}`

const sessionRow = () => ({
  id: 'ses_1',
  userId: 'user_1',
  projectId: 'project_1',
  title: null,
  titledFromInboxId: null,
  mainThreadId: 'thr_1',
  nextInboxId: 1,
  createdAt: NOW,
  archivedAt: null,
  deletedAt: null,
  modelRef: 'anthropic/claude-haiku-4-5',
  modelEffort: 'medium',
  modelFast: false,
  credentialSource: 'platform',
  sandboxType: 'vm',
  sandboxInstanceId: null,
  sandboxStatus: null,
  sandboxStatusAt: null,
  spawnedBySessionId: null,
  nested: true,
  podSessionId: null,
  podRetiredAt: null,
  lastSurface: 'web',
  routineId: null,
  publisher: 'operator',
  readSeq: null,
  podDesiredVcpus: null,
  podDesiredMemoryGb: null,
  podDesiredDiskGb: null,
  podSizeGeneration: 0,
  podActualVcpus: null,
  podActualMemoryGb: null,
  sandboxStatusReason: null,
  contextRestorePendingAt: null,
  podAppliedGeneration: null,
  podResizeError: null,
  podWaitingSince: null,
  podParkedAt: null,
  podParkError: null,
})

describe('the session tables in public', () => {
  const testDb = useTestDatabase()

  async function seedThread() {
    const { db } = testDb()
    await db.orm.public.Session.create(sessionRow())
    await db.orm.public.Thread.create({
      id: 'thr_1',
      sessionId: 'ses_1',
      headSeq: 0,
      headHash: 'genesis',
      visibility: '{"spans":[]}',
      createdAt: NOW,
    })
  }

  it('creates and reads a session through db.orm.public', async () => {
    const { db } = testDb()
    await db.orm.public.Session.create(sessionRow())
    expect(await db.orm.public.Session.first({ id: 'ses_1' })).toEqual(sessionRow())
  })

  it('round-trips canonical text containing \\u0000 and lone surrogate escapes byte-identical', async () => {
    const { db, pool } = testDb()
    await seedThread()
    await db.orm.public.Event.create({
      threadId: 'thr_1',
      seq: 1,
      id: 'evt_1',
      epoch: 1,
      type: 'message',
      runId: 'run_1',
      at: NOW,
      prevHash: 'genesis',
      hash: 'h1',
      canonical: NUL_ESCAPE,
    })
    const row = await db.orm.public.Event.first({ id: 'evt_1' })
    expect(row?.canonical).toBe(NUL_ESCAPE)
    expect(row?.canonical.length).toBe(NUL_ESCAPE.length)
    const raw = await pool.query<{ canonical: string }>(
      'SELECT canonical FROM "public"."Event" WHERE id = $1',
      ['evt_1'],
    )
    expect(raw.rows[0]?.canonical).toBe(NUL_ESCAPE)
  })

  it('truncateAll empties every public table', async () => {
    const { db, pool } = testDb()
    await seedThread()
    await db.orm.public.InboxEntry.create({
      sessionId: 'ses_1',
      inboxId: 1,
      kind: 'user',
      payload: '{}',
      postedAt: NOW,
    })
    await db.orm.public.Lease.create({
      sessionId: 'ses_1',
      epoch: 1,
      holderHostId: null,
      wantsHolder: false,
    })
    await db.orm.public.Event.create({
      threadId: 'thr_1',
      seq: 1,
      id: 'evt_1',
      epoch: 1,
      type: 'message',
      runId: 'run_1',
      at: NOW,
      prevHash: 'genesis',
      hash: 'h1',
      canonical: '{}',
    })
    const { truncateAll } = await import('../testing')
    await truncateAll()
    for (const table of ['Session', 'Thread', 'Event', 'InboxEntry', 'Lease']) {
      const count = await pool.query<{ n: string }>(`SELECT count(*) AS n FROM "public"."${table}"`)
      expect(count.rows[0]?.n).toBe('0')
    }
  })
})
