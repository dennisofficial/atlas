import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { stampEvent, toEventId, toRunId, toThreadId, type EventDraft } from '@dltech/atlas-core'
import { describe, expect, test } from 'bun:test'
import { Pool } from 'pg'

import type { ObservableRuntime } from '../../runtime'
import { JobConflictError, RuntimeBusyError, RuntimeLeaseLostError } from '../../runtime'
import { postgresRuntime, sqliteRuntime } from '../../runtime/backends'

export const runId = crypto.randomUUID().slice(0, 8)

export const threadOf = (name: string): string => `${runId}-${name}`

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

export const captured = async (fn: () => Promise<unknown>): Promise<unknown> => {
  try {
    await fn()
    return undefined
  } catch (error) {
    return error
  }
}

export const draft = (text: string): EventDraft => ({ type: 'user-said', text })

export const eventOf = (args: { threadId: string; seq: number; text: string }) =>
  stampEvent({
    draft: { type: 'user-said', text: args.text },
    envelope: {
      id: toEventId(`${args.threadId}-${args.seq}`),
      seq: args.seq,
      threadId: toThreadId(args.threadId),
      runId: toRunId(`${runId}-run`),
      depth: 0,
      at: '2026-12-16T00:00:00.000Z',
    },
  })

export type Backend = {
  readonly name: string
  readonly make: (leaseMs?: number) => ObservableRuntime
  readonly end: () => Promise<void>
}

const sqliteDir = await mkdtemp(join(tmpdir(), 'atlas-sdk-runtime-'))

export const sqlitePath = join(sqliteDir, 'runtime.sqlite')

export const sqliteBackend: Backend = {
  name: 'sqlite',
  make: (leaseMs) =>
    sqliteRuntime(leaseMs === undefined ? sqlitePath : { path: sqlitePath, leaseMs }),
  end: async () => undefined,
}

export const postgresPool = (): Pool | undefined => {
  const url = process.env.ATLAS_TEST_DATABASE_URL
  if (url === undefined || url === '') return undefined
  return new Pool({ connectionString: url })
}

export const postgresBackend = (pool: Pool): Backend => ({
  name: 'postgres',
  make: (leaseMs) => postgresRuntime(leaseMs === undefined ? { db: pool } : { db: pool, leaseMs }),
  end: async () => undefined,
})

export const suite = (backend: Backend): void => {
  describe(`${backend.name} runtime`, () => {
    test('keeps threads isolated', async () => {
      const runtime = backend.make()
      const left = threadOf(`${backend.name}-isolated-left`)
      const right = threadOf(`${backend.name}-isolated-right`)
      try {
        const leftId = await runtime.enqueue({ threadId: left, draft: draft('left') })
        const rightId = await runtime.enqueue({ threadId: right, draft: draft('right') })
        expect([leftId, rightId]).toEqual([1, 1])

        const lease = await runtime.claim(left)
        const pending = await lease.pending()
        expect(pending.map((entry) => entry.draft)).toEqual([draft('left')])
        await lease.release()

        expect(await runtime.load(right)).toEqual([])
      } finally {
        await runtime.close()
      }
    })

    test('refuses a second owner while the lease is alive', async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-busy`)
      try {
        const lease = await runtime.claim(thread)
        const failure = await captured(() => runtime.claim(thread))
        expect(failure).toBeInstanceOf(RuntimeBusyError)
        await lease.release()
        const second = await runtime.claim(thread)
        await second.release()
      } finally {
        await runtime.close()
      }
    })

    test('grants exactly one of two simultaneous claims', async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-race`)
      try {
        const results = await Promise.allSettled([runtime.claim(thread), runtime.claim(thread)])
        const granted = results.filter((result) => result.status === 'fulfilled')
        const refused = results.filter((result) => result.status === 'rejected')
        expect(granted).toHaveLength(1)
        expect(refused).toHaveLength(1)
        expect((refused[0] as PromiseRejectedResult).reason).toBeInstanceOf(RuntimeBusyError)
        const lease = (
          granted[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof runtime.claim>>>
        ).value
        await lease.release()
      } finally {
        await runtime.close()
      }
    })

    test('reclaims an expired lease and fences the stale owner', async () => {
      const thread = threadOf(`${backend.name}-expiry`)
      const stale = backend.make(150)
      const fresh = backend.make()
      try {
        const staleLease = await stale.claim(thread)
        await sleep(400)
        const freshLease = await fresh.claim(thread)

        expect(await captured(() => staleLease.renew())).toBeInstanceOf(RuntimeLeaseLostError)
        expect(await captured(() => staleLease.pending())).toBeInstanceOf(RuntimeLeaseLostError)
        expect(await captured(() => staleLease.discard([1]))).toBeInstanceOf(RuntimeLeaseLostError)
        expect(await captured(() => staleLease.release())).toBeUndefined()

        await freshLease.append({
          events: [eventOf({ threadId: thread, seq: 1, text: 'fresh' })],
          consumed: [],
        })
        expect(
          await captured(() =>
            staleLease.append({
              events: [eventOf({ threadId: thread, seq: 2, text: 'stale' })],
              consumed: [],
            }),
          ),
        ).toBeInstanceOf(RuntimeLeaseLostError)

        const fenced = await captured(() =>
          freshLease.append({
            events: [eventOf({ threadId: thread, seq: 3, text: 'gap' })],
            consumed: [],
          }),
        )
        expect(fenced).toBeInstanceOf(RuntimeLeaseLostError)
        expect(await fresh.load(thread)).toHaveLength(1)
        await freshLease.release()
      } finally {
        await stale.close()
        await fresh.close()
      }
    })

    test('keeps inbox entries until the atomic append consumes them', async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-inbox-atomic`)
      try {
        const id = await runtime.enqueue({ threadId: thread, draft: draft('go') })
        const lease = await runtime.claim(thread)
        expect((await lease.pending()).map((entry) => entry.id)).toEqual([id])

        const blocked = await captured(() =>
          lease.append({
            events: [eventOf({ threadId: thread, seq: 5, text: 'wrong seq' })],
            consumed: [id],
          }),
        )
        expect(blocked).toBeInstanceOf(RuntimeLeaseLostError)
        expect((await lease.pending()).map((entry) => entry.id)).toEqual([id])
        expect(await runtime.load(thread)).toEqual([])

        const missing = await captured(() =>
          lease.append({
            events: [eventOf({ threadId: thread, seq: 1, text: 'ok' })],
            consumed: [id + 7],
          }),
        )
        expect(missing).toBeInstanceOf(Error)
        expect((await lease.pending()).map((entry) => entry.id)).toEqual([id])

        await lease.append({
          events: [eventOf({ threadId: thread, seq: 1, text: 'ok' })],
          consumed: [id],
        })
        expect(await lease.pending()).toEqual([])
        expect(await runtime.load(thread)).toHaveLength(1)

        const again = await captured(() => lease.discard([id]))
        expect(again).toBeInstanceOf(Error)
        await lease.release()
      } finally {
        await runtime.close()
      }
    })

    test('discards pending input without appending it', async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-discard`)
      try {
        const first = await runtime.enqueue({ threadId: thread, draft: draft('one') })
        const second = await runtime.enqueue({ threadId: thread, draft: draft('two') })
        const lease = await runtime.claim(thread)
        await lease.discard([first])
        expect((await lease.pending()).map((entry) => entry.id)).toEqual([second])
        expect(await runtime.load(thread)).toEqual([])
        await lease.release()
      } finally {
        await runtime.close()
      }
    })

    test('roundtrips events in seq order and numbers inbox ids monotonically', async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-roundtrip`)
      try {
        const ids = [
          await runtime.enqueue({ threadId: thread, draft: draft('one') }),
          await runtime.enqueue({ threadId: thread, draft: draft('two') }),
          await runtime.enqueue({ threadId: thread, draft: draft('three') }),
        ]
        expect(ids).toEqual([1, 2, 3])

        const lease = await runtime.claim(thread)
        const pending = await lease.pending()
        expect(pending.map((entry) => entry.draft)).toEqual([
          draft('one'),
          draft('two'),
          draft('three'),
        ])

        await lease.append({
          events: [
            eventOf({ threadId: thread, seq: 1, text: 'a' }),
            eventOf({ threadId: thread, seq: 2, text: 'b' }),
          ],
          consumed: [ids[0] ?? 0, ids[1] ?? 0],
        })
        await lease.append({
          events: [eventOf({ threadId: thread, seq: 3, text: 'c' })],
          consumed: [ids[2] ?? 0],
        })
        await lease.release()

        const loaded = await runtime.load(thread)
        expect(loaded.map((event) => (event as { seq: number }).seq)).toEqual([1, 2, 3])
        expect(loaded.map((event) => (event as { text: string }).text)).toEqual(['a', 'b', 'c'])

        const reopened = backend.make()
        try {
          expect(await reopened.load(thread)).toHaveLength(3)
        } finally {
          await reopened.close()
        }
      } finally {
        await runtime.close()
      }
    })
    test('records one job once and returns the result a retry needs', async () => {
      const runtime = backend.make()
      const jobs = runtime.jobs
      if (jobs === undefined) throw new Error(`${backend.name} has no job ledger`)
      const jobId = threadOf(`${backend.name}-job-record`)
      const result = { status: 'completed', text: 'done' }
      try {
        const first = await jobs.begin({ jobId, plan: '{"work":"one"}', fromSeq: 0 })
        expect(first).toEqual({ jobId, plan: '{"work":"one"}', fromSeq: 0 })
        expect(await jobs.read(jobId)).toEqual(first)

        await jobs.settle({ jobId, result })
        const again = await jobs.begin({ jobId, plan: '{"work":"one"}', fromSeq: 7 })
        expect(again).toEqual({ jobId, plan: '{"work":"one"}', fromSeq: 0, result })

        const reopened = backend.make()
        try {
          expect(await reopened.jobs?.read(jobId)).toEqual(again)
        } finally {
          await reopened.close()
        }
      } finally {
        await runtime.close()
      }
    })

    test('refuses a job id that is reused for different work', async () => {
      const runtime = backend.make()
      const jobs = runtime.jobs
      if (jobs === undefined) throw new Error(`${backend.name} has no job ledger`)
      const jobId = threadOf(`${backend.name}-job-conflict`)
      try {
        await jobs.begin({ jobId, plan: '{"work":"one"}', fromSeq: 0 })
        const failure = await captured(() =>
          jobs.begin({ jobId, plan: '{"work":"two"}', fromSeq: 0 }),
        )
        expect(failure).toBeInstanceOf(JobConflictError)
      } finally {
        await runtime.close()
      }
    })

    test('refuses to settle a job it never recorded', async () => {
      const runtime = backend.make()
      const jobs = runtime.jobs
      if (jobs === undefined) throw new Error(`${backend.name} has no job ledger`)
      const jobId = threadOf(`${backend.name}-job-missing`)
      try {
        const failure = await captured(() => jobs.settle({ jobId, result: { status: 'idle' } }))
        expect(failure).toBeInstanceOf(Error)
      } finally {
        await runtime.close()
      }
    })
  })
}
