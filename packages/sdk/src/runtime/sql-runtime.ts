import { isDeepStrictEqual } from 'node:util'
import { toThreadId, type EventDraft } from '@dltech/atlas-core'
import { statusOf } from '../thread-lifecycle'

import type { LifecycleMark } from '../lifecycle'
import type { ObservableRuntime, RuntimeLease } from '../runtime'
import { discoveryReader } from './sql-discovery'
import { IdempotencyConflictError, RuntimeBusyError, RuntimeLeaseLostError } from '../runtime'
import { RUNTIME_SCHEMA, RUNTIME_TABLE } from './schema'
import { inspectSnapshot, lifecycleSql } from './sql-lifecycle'
import { jobLedger } from './sql-jobs'
import { indexOutput, outputReader } from './sql-output'

export type SqlValue = string | number | null

export type SqlResult = { changes: number }

export type SqlQuery = {
  run(sql: string, params?: readonly SqlValue[]): Promise<SqlResult>
  get<Row>(sql: string, params?: readonly SqlValue[]): Promise<Row | undefined>
  all<Row>(sql: string, params?: readonly SqlValue[]): Promise<Row[]>
}

export type SqlRuntimeDriver = SqlQuery & {
  readonly kind: string
  readonly now: string
  readonly lockLease: string
  exists?(): Promise<boolean>
  transaction<T>(fn: (tx: SqlQuery) => Promise<T>): Promise<T>
  isSchemaConflict(error: unknown): boolean
  close(): Promise<void>
}

export type SqlRuntimeOptions = {
  readonly driver: SqlRuntimeDriver
  readonly leaseMs?: number | undefined
}

export const DEFAULT_LEASE_MS = 15_000
export const MIN_LEASE_MS = 100

type InboxRow = { id: number; body: string }

type LogRow = { body: string }

const isLive = (value: unknown): boolean => value === true || Number(value) === 1

const statementsOf = (args: { now: string; lockLease: string }) => ({
  ensureThread: `INSERT INTO ${RUNTIME_TABLE.thread} (thread_id, last_seq, next_inbox)
    VALUES (?, 0, 1) ON CONFLICT (thread_id) DO NOTHING`,
  readLiveLease: `SELECT expires_at > ${args.now} AS live FROM ${RUNTIME_TABLE.lease}
    WHERE thread_id = ? AND token = ? ${args.lockLease}`,
  takeOverLease: `UPDATE ${RUNTIME_TABLE.lease} SET token = ?, expires_at = ${args.now} + ?
    WHERE thread_id = ? AND expires_at <= ${args.now}`,
  insertLease: `INSERT INTO ${RUNTIME_TABLE.lease} (thread_id, token, expires_at)
    VALUES (?, ?, ${args.now} + ?) ON CONFLICT (thread_id) DO NOTHING`,
  renewLease: `UPDATE ${RUNTIME_TABLE.lease} SET expires_at = ${args.now} + ?
    WHERE thread_id = ? AND token = ? AND expires_at > ${args.now}`,
  dropLease: `DELETE FROM ${RUNTIME_TABLE.lease} WHERE thread_id = ? AND token = ?`,
  readHead: `SELECT last_seq FROM ${RUNTIME_TABLE.thread} WHERE thread_id = ?`,
  moveHead: `UPDATE ${RUNTIME_TABLE.thread} SET last_seq = ? WHERE thread_id = ?`,
  takeInboxId: `UPDATE ${RUNTIME_TABLE.thread} SET next_inbox = next_inbox + 1
    WHERE thread_id = ? RETURNING next_inbox - 1 AS id`,
  insertEvent: `INSERT INTO ${RUNTIME_TABLE.event} (thread_id, seq, body) VALUES (?, ?, ?)`,
  insertInbox: `INSERT INTO ${RUNTIME_TABLE.inbox} (thread_id, id, body, consumed)
    VALUES (?, ?, ?, 0)`,
  readKeyedReceipt: `SELECT i.id AS id, i.body AS body
    FROM ${RUNTIME_TABLE.inboxKey} k
    JOIN ${RUNTIME_TABLE.inbox} i ON i.thread_id = k.thread_id AND i.id = k.inbox_id
    WHERE k.thread_id = ? AND k.idempotency_key = ?`,
  claimKey: `INSERT INTO ${RUNTIME_TABLE.inboxKey} (thread_id, idempotency_key, inbox_id)
    VALUES (?, ?, ?) ON CONFLICT (thread_id, idempotency_key) DO NOTHING`,
  consumeInbox: `UPDATE ${RUNTIME_TABLE.inbox} SET consumed = 1
    WHERE thread_id = ? AND id = ? AND consumed = 0`,
  readCheckpoint: `SELECT value FROM ${RUNTIME_TABLE.checkpoint} WHERE thread_id = ? AND name = ?`,
  writeCheckpoint: `INSERT INTO ${RUNTIME_TABLE.checkpoint} (thread_id, name, value)
    VALUES (?, ?, ?) ON CONFLICT (thread_id, name) DO UPDATE SET value = excluded.value`,
  pendingInbox: `SELECT id, body FROM ${RUNTIME_TABLE.inbox}
    WHERE thread_id = ? AND consumed = 0 ORDER BY id`,
  readLog: `SELECT body FROM ${RUNTIME_TABLE.event} WHERE thread_id = ? ORDER BY seq`,
  readLogAfter: `SELECT body FROM ${RUNTIME_TABLE.event} WHERE thread_id = ? AND seq > ?
    ORDER BY seq LIMIT ?`,
})

export const createSqlRuntime = (options: SqlRuntimeOptions): ObservableRuntime => {
  const { driver } = options
  const leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS
  if (!Number.isInteger(leaseMs) || leaseMs < MIN_LEASE_MS) {
    throw new RangeError(`leaseMs must be an integer of at least ${MIN_LEASE_MS}`)
  }

  const sql = statementsOf({ now: driver.now, lockLease: driver.lockLease })
  const lifecycle = lifecycleSql({ now: driver.now })
  let booted: Promise<void> | undefined

  const boot = (): Promise<void> => {
    booted ??= (async () => {
      for (const statement of RUNTIME_SCHEMA) {
        try {
          await driver.run(statement)
        } catch (error) {
          if (!driver.isSchemaConflict(error)) throw error
        }
      }
    })()
    return booted
  }

  const requireLease = async (tx: SqlQuery, threadId: string, token: string): Promise<void> => {
    const row = await tx.get<{ live: unknown }>(sql.readLiveLease, [threadId, token])
    if (row === undefined || !isLive(row.live)) throw new RuntimeLeaseLostError(threadId)
  }

  const consume = async (tx: SqlQuery, threadId: string, ids: readonly number[]): Promise<void> => {
    for (const id of ids) {
      const { changes } = await tx.run(sql.consumeInbox, [threadId, id])
      if (changes !== 1) throw new Error(`Inbox ${id} is not pending on thread ${threadId}`)
    }
  }

  const leaseOf = (threadId: string, token: string): RuntimeLease => ({
    renew: async () => {
      await boot()
      const { changes } = await driver.run(sql.renewLease, [leaseMs, threadId, token])
      if (changes !== 1) throw new RuntimeLeaseLostError(threadId)
    },
    release: async () => {
      await boot()
      await driver.run(sql.dropLease, [threadId, token])
    },
    append: async (args) => {
      await boot()
      await driver.transaction(async (tx) => {
        await requireLease(tx, threadId, token)
        const head = await tx.get<{ last_seq: number }>(sql.readHead, [threadId])
        const expected = Number(head?.last_seq ?? 0) + 1
        args.events.forEach((event, index) => {
          if (event.threadId !== threadId) {
            throw new Error(`Event ${event.id} belongs to thread ${event.threadId}`)
          }
          if (event.seq !== expected + index) throw new RuntimeLeaseLostError(threadId)
        })
        for (const event of args.events) {
          await tx.run(sql.insertEvent, [threadId, event.seq, JSON.stringify(event)])
        }
        const last = args.events.at(-1)
        if (last !== undefined) await tx.run(sql.moveHead, [last.seq, threadId])
        await consume(tx, threadId, args.consumed)
      })
    },
    readMark: async () => {
      await boot()
      const row = await driver.transaction(async (tx) => {
        await requireLease(tx, threadId, token)
        return tx.get<{ mark: string }>(lifecycle.readMark, [threadId])
      })
      return row === undefined ? undefined : (JSON.parse(row.mark) as LifecycleMark)
    },
    mark: async (mark) => {
      await boot()
      await driver.transaction(async (tx) => {
        await requireLease(tx, threadId, token)
        if (mark === undefined) {
          await tx.run(lifecycle.clearMark, [threadId])
          return
        }
        const head = await tx.get<{ last_seq: number }>(sql.readHead, [threadId])
        const seq = Number(head?.last_seq ?? 0)
        await tx.run(lifecycle.upsertMark, [threadId, seq, JSON.stringify(mark)])
        await indexOutput({ tx, threadId, mark })
      })
    },
    pending: async () => {
      await boot()
      return driver.transaction(async (tx) => {
        await requireLease(tx, threadId, token)
        const rows = await tx.all<InboxRow>(sql.pendingInbox, [threadId])
        return rows.map((row) => ({
          id: Number(row.id),
          draft: JSON.parse(row.body) as EventDraft,
        }))
      })
    },
    discard: async (ids) => {
      await boot()
      await driver.transaction(async (tx) => {
        await requireLease(tx, threadId, token)
        await consume(tx, threadId, ids)
      })
    },
  })

  const inspect = async (threadId: string) => {
    if (driver.exists && !(await driver.exists()))
      return { live: false, pendingInputs: 0, events: [] }
    return inspectSnapshot({ query: driver, statements: lifecycle, threadId })
  }

  const nextInboxId = async (tx: SqlQuery, threadId: string): Promise<number> => {
    const row = await tx.get<{ id: number }>(sql.takeInboxId, [threadId])
    if (row === undefined) throw new Error(`No thread row for thread ${threadId}`)
    return Number(row.id)
  }

  const enqueueKeyed = async (args: {
    tx: SqlQuery
    threadId: string
    draft: EventDraft
    idempotencyKey: string
  }): Promise<number> => {
    const { tx, threadId, draft, idempotencyKey } = args
    const body = JSON.stringify(draft)
    const receipt = async () => {
      const row = await tx.get<InboxRow>(sql.readKeyedReceipt, [threadId, idempotencyKey])
      if (!row) return undefined
      if (row.body !== body && !isDeepStrictEqual(JSON.parse(row.body), JSON.parse(body)))
        throw new IdempotencyConflictError(threadId, idempotencyKey)
      return Number(row.id)
    }
    const previous = await receipt()
    if (previous !== undefined) return previous
    const id = await nextInboxId(tx, threadId)
    const claimed = await tx.run(sql.claimKey, [threadId, idempotencyKey, id])
    if (claimed.changes !== 1) {
      const raced = await receipt()
      if (raced === undefined) throw new Error(`Idempotency key row vanished on ${threadId}`)
      return raced
    }
    await tx.run(sql.insertInbox, [threadId, id, body])
    return id
  }

  const status: ObservableRuntime['status'] = async (threadId) =>
    statusOf({ threadId: toThreadId(threadId), snapshot: await inspect(threadId) })

  return {
    kind: driver.kind,
    leaseMs,
    features: { idempotencyKey: true, discovery: true },
    jobs: jobLedger({ driver, boot }),
    checkpoint: {
      read: async (threadId, key) => {
        await boot()
        const row = await driver.get<{ value: string }>(sql.readCheckpoint, [threadId, key])
        return row?.value
      },
      write: async (threadId, key, value) => {
        await boot()
        await driver.run(sql.writeCheckpoint, [threadId, key, value])
      },
    },
    claim: async (threadId) => {
      await boot()
      const token = crypto.randomUUID()
      await driver.transaction(async (tx) => {
        await tx.run(sql.ensureThread, [threadId])
        const taken = await tx.run(sql.takeOverLease, [token, leaseMs, threadId])
        if (taken.changes === 1) return
        const inserted = await tx.run(sql.insertLease, [threadId, token, leaseMs])
        if (inserted.changes !== 1) throw new RuntimeBusyError(threadId)
      })
      return leaseOf(threadId, token)
    },
    load: async (threadId) => {
      await boot()
      const rows = await driver.all<LogRow>(sql.readLog, [threadId])
      return rows.map((row) => JSON.parse(row.body) as unknown)
    },
    loadAfter: async (threadId, after, limit = 1000) => {
      await boot()
      const rows = await driver.all<LogRow>(sql.readLogAfter, [threadId, after, limit])
      return rows.map((row) => JSON.parse(row.body) as unknown)
    },
    enqueue: async (args) => {
      await boot()
      return driver.transaction(async (tx) => {
        await tx.run(sql.ensureThread, [args.threadId])
        if (args.idempotencyKey !== undefined) {
          return enqueueKeyed({ ...args, tx, idempotencyKey: args.idempotencyKey })
        }
        const id = await nextInboxId(tx, args.threadId)
        await tx.run(sql.insertInbox, [args.threadId, id, JSON.stringify(args.draft)])
        return id
      })
    },
    inspect,
    status,
    discover: discoveryReader({ driver, boot, status }),
    readOutput: outputReader({ driver, inspect }),
    close: () => driver.close(),
  }
}
