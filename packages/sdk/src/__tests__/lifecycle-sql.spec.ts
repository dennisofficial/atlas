import { Database } from 'bun:sqlite'
import { afterAll, describe, expect, test } from 'bun:test'
import { existsSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EAgentStatus, type LifecycleMark } from '../lifecycle'
import { RuntimeLeaseLostError, type RuntimeLease } from '../runtime'
import { RUNTIME_SCHEMA, RUNTIME_TABLE } from '../runtime/schema'
import { sqliteRuntime } from '../runtime/sqlite'
import {
  captured,
  draft,
  eventOf,
  postgresBackend,
  postgresPool,
  sleep,
  sqliteBackend,
  threadOf,
  type Backend,
} from './runtime-fixtures/backends'

const markOf = (lease: RuntimeLease): ((mark: LifecycleMark | undefined) => Promise<void>) => {
  const mark = lease.mark
  if (mark === undefined) throw new Error('lease has no mark')
  return mark
}

const empty = { events: [], live: false, pendingInputs: 0 }

const textsOf = (snapshot: { events: readonly unknown[] }): string[] =>
  snapshot.events.map((event) => (event as { text: string }).text)

const lifecycleSuite = (backend: Backend): void => {
  describe(`${backend.name} lifecycle`, () => {
    test('reads an empty snapshot for a thread that was never used', async () => {
      const runtime = backend.make()
      try {
        expect(await runtime.inspect(threadOf(`${backend.name}-lifecycle-empty`))).toEqual(empty)
      } finally {
        await runtime.close()
      }
    })

    test('reports the ordered log, the live lease and unconsumed inputs', async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-lifecycle-snapshot`)
      try {
        const first = await runtime.enqueue({ threadId: thread, draft: draft('one') })
        const second = await runtime.enqueue({ threadId: thread, draft: draft('two') })
        expect(await runtime.inspect(thread)).toEqual({
          events: [],
          live: false,
          pendingInputs: 2,
          lastPendingId: second,
        })

        const lease = await runtime.claim(thread)
        await lease.append({
          events: [eventOf({ threadId: thread, seq: 1, text: 'a' })],
          consumed: [first],
        })
        const snapshot = await runtime.inspect(thread)
        expect(snapshot.live).toBe(true)
        expect(snapshot.pendingInputs).toBe(1)
        expect(snapshot.mark).toBeUndefined()
        expect(textsOf(snapshot)).toEqual(['a'])

        await lease.append({
          events: [eventOf({ threadId: thread, seq: 2, text: 'b' })],
          consumed: [second],
        })
        expect(textsOf(await runtime.inspect(thread))).toEqual(['a', 'b'])

        await lease.release()
        const closed = await runtime.inspect(thread)
        expect(closed.live).toBe(false)
        expect(textsOf(closed)).toEqual(['a', 'b'])
      } finally {
        await runtime.close()
      }
    })

    test('does not claim, renew or mutate the thread it inspects', async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-lifecycle-readonly`)
      try {
        const lease = await runtime.claim(thread)
        await lease.append({
          events: [eventOf({ threadId: thread, seq: 1, text: 'held' })],
          consumed: [],
        })
        const before = await runtime.inspect(thread)
        const after = await runtime.inspect(thread)
        expect(after).toEqual(before)
        expect(await captured(() => lease.renew())).toBeUndefined()
        await lease.release()
        expect((await runtime.inspect(thread)).live).toBe(false)
      } finally {
        await runtime.close()
      }
    })

    test('writes a mark at the head and drops it once the head advances', async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-lifecycle-mark`)
      try {
        const lease = await runtime.claim(thread)
        const mark = markOf(lease)
        await mark({ status: EAgentStatus.Paused })
        expect((await runtime.inspect(thread)).mark).toEqual({ status: EAgentStatus.Paused })

        await lease.append({
          events: [eventOf({ threadId: thread, seq: 1, text: 'a' })],
          consumed: [],
        })
        expect((await runtime.inspect(thread)).mark).toBeUndefined()

        await mark({ status: EAgentStatus.Completed })
        expect((await runtime.inspect(thread)).mark).toEqual({ status: EAgentStatus.Completed })

        await mark({ status: EAgentStatus.Paused })
        expect((await runtime.inspect(thread)).mark).toEqual({ status: EAgentStatus.Paused })

        await mark(undefined)
        expect((await runtime.inspect(thread)).mark).toBeUndefined()
        await lease.release()
      } finally {
        await runtime.close()
      }
    })

    test('keeps a stopping mark across head advances until it is cleared', async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-lifecycle-stopping`)
      try {
        const lease = await runtime.claim(thread)
        const mark = markOf(lease)
        await mark({ status: EAgentStatus.Stopping })
        await lease.append({
          events: [eventOf({ threadId: thread, seq: 1, text: 'a' })],
          consumed: [],
        })
        expect((await runtime.inspect(thread)).mark).toEqual({ status: EAgentStatus.Stopping })

        await lease.append({
          events: [eventOf({ threadId: thread, seq: 2, text: 'b' })],
          consumed: [],
        })
        expect((await runtime.inspect(thread)).mark).toEqual({ status: EAgentStatus.Stopping })

        await mark(undefined)
        expect((await runtime.inspect(thread)).mark).toBeUndefined()
        await lease.release()
      } finally {
        await runtime.close()
      }
    })

    test('reads the mark back from the lease without loading the log', async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-lifecycle-read-mark`)
      try {
        const lease = await runtime.claim(thread)
        expect(await lease.readMark?.()).toBeUndefined()

        const cutoff: LifecycleMark = {
          status: EAgentStatus.Stopping,
          through: 4,
          pendingAtPause: 2,
        }
        await markOf(lease)(cutoff)
        await lease.append({
          events: [eventOf({ threadId: thread, seq: 1, text: 'a' })],
          consumed: [],
        })
        expect(await lease.readMark?.()).toEqual(cutoff)

        await markOf(lease)(undefined)
        expect(await lease.readMark?.()).toBeUndefined()
        await lease.release()
      } finally {
        await runtime.close()
      }
    })

    test('new work after a crashed stop stays visible to a read-only scheduler', async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-after-stop`)
      try {
        const through = await runtime.enqueue({ threadId: thread, draft: draft('old') })
        const lease = await runtime.claim(thread)
        await markOf(lease)({ status: EAgentStatus.Stopping, through })
        expect((await runtime.status(thread)).status).toBe(EAgentStatus.Stopping)
        await lease.release()
        expect((await runtime.status(thread)).status).toBe(EAgentStatus.Cancelled)
        await runtime.enqueue({ threadId: thread, draft: draft('new') })
        expect((await runtime.status(thread)).status).toBe(EAgentStatus.Recoverable)
      } finally {
        await runtime.close()
      }
    })

    test('fences a stale lease out of writing a mark', async () => {
      const thread = threadOf(`${backend.name}-lifecycle-stale`)
      const stale = backend.make(150)
      const fresh = backend.make()
      try {
        const staleLease = await stale.claim(thread)
        await sleep(400)
        const freshLease = await fresh.claim(thread)

        expect(
          await captured(() => markOf(staleLease)({ status: EAgentStatus.Paused })),
        ).toBeInstanceOf(RuntimeLeaseLostError)

        await markOf(freshLease)({ status: EAgentStatus.Paused })
        expect((await fresh.inspect(thread)).mark).toEqual({ status: EAgentStatus.Paused })
        await freshLease.release()
      } finally {
        await stale.close()
        await fresh.close()
      }
    })
  })
}

lifecycleSuite(sqliteBackend)

const pool = postgresPool()

if (pool !== undefined) {
  afterAll(async () => {
    await pool.end()
  })
  lifecycleSuite(postgresBackend(pool))
}

const tableNames = (path: string): string[] => {
  const db = new Database(path)
  try {
    const rows = db.query("SELECT name FROM sqlite_master WHERE type = 'table'").all()
    return rows.map((row) => (row as { name: string }).name)
  } finally {
    db.close()
  }
}

test('inspects a sqlite file with no schema without creating one', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-sdk-lifecycle-empty-'))
  const path = join(dir, 'empty.sqlite')
  const runtime = sqliteRuntime(path)
  try {
    expect(await runtime.inspect('never-booted')).toEqual(empty)
  } finally {
    await runtime.close()
  }
  expect(existsSync(path)).toBe(false)
  expect(tableNames(path)).toEqual([])

  const booted = sqliteRuntime(path)
  try {
    const lease = await booted.claim('booted')
    await lease.release()
  } finally {
    await booted.close()
  }
  expect(tableNames(path)).toContain(RUNTIME_TABLE.thread)
})

test('reads an existing four-table database before it is booted', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-sdk-lifecycle-old-'))
  const path = join(dir, 'old.sqlite')
  const thread = threadOf('sqlite-lifecycle-old')
  const stored = eventOf({ threadId: thread, seq: 1, text: 'from the old schema' })
  const db = new Database(path)
  try {
    for (const statement of RUNTIME_SCHEMA) {
      if (!statement.includes(RUNTIME_TABLE.lifecycle)) db.exec(statement)
    }
    db.prepare(
      `INSERT INTO ${RUNTIME_TABLE.thread} (thread_id, last_seq, next_inbox) VALUES (?, 1, 2)`,
    ).run(thread)
    db.prepare(`INSERT INTO ${RUNTIME_TABLE.event} (thread_id, seq, body) VALUES (?, ?, ?)`).run(
      thread,
      stored.seq,
      JSON.stringify(stored),
    )
  } finally {
    db.close()
  }

  const runtime = sqliteRuntime(path)
  try {
    const snapshot = await runtime.inspect(thread)
    expect(textsOf(snapshot)).toEqual(['from the old schema'])
    expect(snapshot.live).toBe(false)
    expect(snapshot.pendingInputs).toBe(0)
    expect(snapshot.mark).toBeUndefined()
  } finally {
    await runtime.close()
  }
})
