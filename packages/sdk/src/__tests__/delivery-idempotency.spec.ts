import { Database } from 'bun:sqlite'
import { afterAll, describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { toThreadId } from '@dltech/atlas-core'

import { SdkIntake } from '../intake'
import { IdempotencyConflictError, RuntimeCapabilityError, type AgentRuntime } from '../runtime'
import { sqliteRuntime } from '../runtime/backends'
import { RUNTIME_SCHEMA, RUNTIME_TABLE } from '../runtime/schema'
import {
  captured,
  draft,
  eventOf,
  postgresBackend,
  postgresPool,
  sqliteBackend,
  threadOf,
  type Backend,
} from './runtime-fixtures/backends'

const pool = postgresPool()
const backends: Backend[] = [sqliteBackend]
if (pool !== undefined) {
  backends.push(postgresBackend(pool))
  afterAll(async () => {
    await pool.end()
  })
}

describe('idempotency keys', () => {
  for (const backend of backends) {
    test(`${backend.name}: a repeated key with the same payload returns the first receipt`, async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-idem-repeat`)
      try {
        const first = await runtime.enqueue({
          threadId: thread,
          draft: draft('go'),
          idempotencyKey: 'evt-1',
        })
        const second = await runtime.enqueue({
          threadId: thread,
          draft: { text: 'go', type: 'user-said' },
          idempotencyKey: 'evt-1',
        })
        expect(second).toBe(first)
        const lease = await runtime.claim(thread)
        expect((await lease.pending()).map((entry) => entry.id)).toEqual([first])
        await lease.release()
      } finally {
        await runtime.close()
      }
    })

    test(`${backend.name}: a receipt survives consumption`, async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-idem-consumed`)
      try {
        const id = await runtime.enqueue({
          threadId: thread,
          draft: draft('go'),
          idempotencyKey: 'evt-1',
        })
        const lease = await runtime.claim(thread)
        await lease.append({
          events: [eventOf({ threadId: thread, seq: 1, text: 'ok' })],
          consumed: [id],
        })
        await lease.release()

        const again = await runtime.enqueue({
          threadId: thread,
          draft: draft('go'),
          idempotencyKey: 'evt-1',
        })
        expect(again).toBe(id)

        const reopened = await runtime.claim(thread)
        expect(await reopened.pending()).toEqual([])
        expect(await runtime.load(thread)).toHaveLength(1)
        await reopened.release()
      } finally {
        await runtime.close()
      }
    })

    test(`${backend.name}: a changed payload under one key is a conflict`, async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-idem-conflict`)
      try {
        await runtime.enqueue({ threadId: thread, draft: draft('one'), idempotencyKey: 'evt-1' })
        const failure = await captured(() =>
          runtime.enqueue({ threadId: thread, draft: draft('two'), idempotencyKey: 'evt-1' }),
        )
        expect(failure).toBeInstanceOf(IdempotencyConflictError)
        const lease = await runtime.claim(thread)
        expect((await lease.pending()).map((entry) => entry.draft)).toEqual([draft('one')])
        await lease.release()
      } finally {
        await runtime.close()
      }
    })

    test(`${backend.name}: the same key on two threads does not collide`, async () => {
      const runtime = backend.make()
      const left = threadOf(`${backend.name}-idem-left`)
      const right = threadOf(`${backend.name}-idem-right`)
      try {
        const leftId = await runtime.enqueue({
          threadId: left,
          draft: draft('x'),
          idempotencyKey: 'shared',
        })
        const rightId = await runtime.enqueue({
          threadId: right,
          draft: draft('x'),
          idempotencyKey: 'shared',
        })
        expect([leftId, rightId]).toEqual([1, 1])
      } finally {
        await runtime.close()
      }
    })

    test(`${backend.name}: racing producers of one key get one receipt`, async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-idem-race`)
      try {
        const ids = await Promise.all([
          runtime.enqueue({ threadId: thread, draft: draft('go'), idempotencyKey: 'evt-1' }),
          runtime.enqueue({ threadId: thread, draft: draft('go'), idempotencyKey: 'evt-1' }),
          runtime.enqueue({ threadId: thread, draft: draft('go'), idempotencyKey: 'evt-1' }),
        ])
        expect(new Set(ids).size).toBe(1)
        const lease = await runtime.claim(thread)
        expect((await lease.pending()).map((entry) => entry.id)).toEqual([ids[0] ?? 0])
        await lease.release()
      } finally {
        await runtime.close()
      }
    })

    test(`${backend.name}: an unkeyed enqueue still appends every time`, async () => {
      const runtime = backend.make()
      const thread = threadOf(`${backend.name}-idem-unkeyed`)
      try {
        const ids = [
          await runtime.enqueue({ threadId: thread, draft: draft('same') }),
          await runtime.enqueue({ threadId: thread, draft: draft('same') }),
        ]
        expect(ids).toEqual([1, 2])
        const lease = await runtime.claim(thread)
        expect((await lease.pending()).map((entry) => entry.id)).toEqual([1, 2])
        await lease.release()
      } finally {
        await runtime.close()
      }
    })
  }

  test('a runtime without the capability rejects a key explicitly', async () => {
    const bare = {
      kind: 'bare',
      leaseMs: 15_000,
      claim: async () => {
        throw new Error('unused')
      },
      load: async () => [],
      enqueue: async () => {
        throw new Error('unused')
      },
      close: async () => undefined,
    } satisfies AgentRuntime
    const intake = new SdkIntake({ runtime: bare, threadId: toThreadId('t') })
    await expect(intake.post(draft('go'), { idempotencyKey: 'evt-1' })).rejects.toBeInstanceOf(
      RuntimeCapabilityError,
    )
    await expect(intake.post(draft('go'))).rejects.toThrow('unused')
  })

  test('the sqlite runtime declares the capability', () => {
    const runtime = sqliteRuntime(':memory:')
    expect(runtime.features?.idempotencyKey).toBe(true)
    expect(runtime.features?.discovery).toBe(true)
    return runtime.close()
  })

  test('an existing database without the key table gains idempotency on boot', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'atlas-sdk-idem-migrate-'))
    const path = join(dir, 'old.sqlite')
    const thread = threadOf('idem-migrate')
    const db = new Database(path)
    try {
      for (const statement of RUNTIME_SCHEMA) {
        if (!statement.includes(RUNTIME_TABLE.inboxKey)) db.exec(statement)
      }
      db.prepare(
        `INSERT INTO ${RUNTIME_TABLE.thread} (thread_id, last_seq, next_inbox) VALUES (?, 0, 1)`,
      ).run(thread)
    } finally {
      db.close()
    }

    const runtime = sqliteRuntime(path)
    try {
      const first = await runtime.enqueue({
        threadId: thread,
        draft: draft('go'),
        idempotencyKey: 'k',
      })
      const second = await runtime.enqueue({
        threadId: thread,
        draft: draft('go'),
        idempotencyKey: 'k',
      })
      expect(second).toBe(first)
    } finally {
      await runtime.close()
    }
  })
})
