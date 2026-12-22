import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'

import { durableEventSink } from '../../remote/durable-sink'
import { eventBatchHandler } from '../../remote/server'
import type { DurableLogRow } from '../../remote/types'
import { assistant } from '../../vercel/__tests__/resume-fixture'
import { resumePointOfStore } from '../../vercel/resume-store'
import { countingEventStore, memoryEventStore } from '../memory'
import type { RemoteEventStore, StoreMessageEntry } from '../port'
import { ESqlDialect, sqlEventStore, type SqlRunner, type SqlValue } from '../sql'

const runner =
  (db: Database): SqlRunner =>
  async (sql: string, params = []) => {
    if (/^\s*(select|with)\b/i.test(sql) || /returning\b/i.test(sql))
      return db.prepare(sql).all(...(params as SqlValue[])) as Record<string, unknown>[]
    db.prepare(sql).run(...(params as SqlValue[]))
    return []
  }

const checkpoints = () => {
  const values = new Map<string, string>()
  return {
    values,
    checkpoint: {
      read: async (threadId: string, key: string) => values.get(`${threadId}:${key}`),
      write: async (threadId: string, key: string, value: string) => {
        values.set(`${threadId}:${key}`, value)
      },
    },
  }
}

const historyOf = (rows: readonly DurableLogRow[]) => {
  const sorted = [...rows].sort((left, right) => left.seq - right.seq)
  const read = 0
  const counted = { rows: 0, read }
  return {
    counted,
    runtime: {
      history: async (options?: { after?: number }) => {
        const after = options?.after ?? 0
        let low = 0
        let high = sorted.length
        while (low < high) {
          const middle = (low + high) >>> 1
          counted.rows += 1
          if ((sorted[middle]?.seq ?? 0) <= after) low = middle + 1
          else high = middle
        }
        const found = sorted.slice(low)
        counted.rows += found.length
        return found
      },
    },
  }
}

test('the SQL live route does not skip a row committed between an empty page and its head read', async () => {
  const db = new Database(':memory:')
  const query = runner(db)
  const abort = new AbortController()
  let inserted = false
  const store = sqlEventStore({
    dialect: ESqlDialect.Sqlite,
    query: async (sql, params) => {
      const result = await query(sql, params)
      if (sql.includes('SELECT cursor, event') && !inserted) {
        inserted = true
        await store.append({
          streamId: 's',
          rows: [{ id: 'e1', event: assistant(1, 'one').event }],
        })
      } else if (sql.includes('SELECT cursor, event') && inserted) {
        abort.abort()
      }
      return result
    },
  })
  const response = await (await import('../../vercel/resume-route')).resumableRoute({
    store,
    streamId: 's',
    signal: abort.signal,
    tailIntervalMs: 0,
  })(new Request('https://x.test'))
  const saved = await response.text()
  expect(saved.includes('"start"')).toBe(true)
})

test('a sunk log resumes from the checkpoint its runtime kept, not from a server high-water', async () => {
  const memory = memoryEventStore()
  const handler = eventBatchHandler({ store: memory })
  const rows = [assistant(1, 'one').event, assistant(2, 'two').event] as DurableLogRow[]
  const history = historyOf(rows)
  const kept = checkpoints()
  const options = {
    url: 'https://x.test/events',
    streamId: 's',
    intervalMs: 0,
    agent: { ...history.runtime, runtime: { checkpoint: kept.checkpoint } },
    fetch: async (url: string | URL | Request, init?: RequestInit) =>
      handler(new Request(String(url), init)),
  }
  const first = durableEventSink(options)
  await first.flush()
  expect(first.stats().cursor).toBe(2)
  await first.close()
  expect(kept.values.get('s:durable-sink:https://x.test/events')).toBe('2')
  const restarted = durableEventSink({
    ...options,
    fetch: (async () => {
      throw new Error('no post expected')
    }) as unknown as typeof fetch,
    agent: { ...historyOf(rows).runtime, runtime: { checkpoint: kept.checkpoint } },
  })
  await restarted.flush()
  await restarted.close()
  expect(restarted.stats().cursor).toBe(2)
})

test('a wiped VM with an empty checkpoint sends its new log and the store dedups nothing', async () => {
  const memory = memoryEventStore()
  const handler = eventBatchHandler({ store: memory })
  await memory.append({
    streamId: 's',
    rows: [{ id: 'old-e100', event: { ...assistant(100, 'old').event, id: 'old-e100' } }],
  })
  const revived = [{ ...assistant(1, 'new').event, id: 'new-e1' }] as DurableLogRow[]
  const kept = checkpoints()
  const sink = durableEventSink({
    url: 'https://x.test/events',
    streamId: 's',
    intervalMs: 0,
    agent: { ...historyOf(revived).runtime, runtime: { checkpoint: kept.checkpoint } },
    fetch: async (url: string | URL | Request, init?: RequestInit) =>
      handler(new Request(String(url), init)),
  })
  await sink.flush()
  await sink.close()
  const saved = await memory.read({ streamId: 's', after: 0 })
  expect(saved.rows.some((row) => row.event.id === 'new-e1')).toBe(true)
})

test('a restarted sink resends rows whose projection write failed before the acknowledgement', async () => {
  const inner = memoryEventStore()
  let fail = true
  const store: RemoteEventStore = {
    ...inner,
    putMessage: async (entry: StoreMessageEntry) => {
      if (entry.messageId === 'r2' && fail) {
        fail = false
        throw new Error('index unavailable')
      }
      await inner.putMessage?.(entry)
    },
  }
  const handler = eventBatchHandler({ store })
  const rows = [assistant(1, 'one', 'r1').event, assistant(2, 'two', 'r2').event] as DurableLogRow[]
  await expect(
    handler(
      new Request('https://x.test/events', {
        method: 'POST',
        body: JSON.stringify({ streamId: 's', epoch: 'old', seq: 0, events: rows }),
      }),
    ),
  ).rejects.toThrow('index unavailable')
  const kept = checkpoints()
  const sink = durableEventSink({
    url: 'https://x.test/events',
    streamId: 's',
    intervalMs: 0,
    agent: { ...historyOf(rows).runtime, runtime: { checkpoint: kept.checkpoint } },
    fetch: async (url: string | URL | Request, init?: RequestInit) =>
      handler(new Request(String(url), init)),
  })
  await sink.flush()
  await sink.close()
  const point = await resumePointOfStore({ store, streamId: 's', last: 50 })
  expect(point.messages.map((message) => message.id)).toEqual(['r1', 'r2'])
})

test('the SQL message page seeks by position instead of sorting every message entry', async () => {
  const db = new Database(':memory:')
  const plans: string[] = []
  const query = runner(db)
  const store = sqlEventStore({
    dialect: ESqlDialect.Sqlite,
    query: async (sql, params) => {
      if (
        sql.includes('SELECT * FROM atlas_sdk_stream_message') ||
        sql.includes('SELECT * FROM atlas_sdk_stream_snapshot')
      ) {
        const plan = db
          .prepare(`EXPLAIN QUERY PLAN ${sql}`)
          .all(...((params ?? []) as SqlValue[])) as {
          detail: string
        }[]
        plans.push(...plan.map((entry) => entry.detail))
      }
      return query(sql, params)
    },
  })
  await store.putMessage?.({
    streamId: 's',
    fingerprint: 'f',
    messageId: 'm1',
    rowCursor: 0,
    position: 0,
    chunkCount: 0,
  })
  await store.putSnapshot?.({
    streamId: 's',
    fingerprint: 'f',
    rowCursor: 1,
    position: 0,
    chunkCount: 0,
    state: {},
  })
  await store.messages?.({ streamId: 's', fingerprint: 'f', limit: 1 })
  await store.latestSnapshot?.({ streamId: 's', fingerprint: 'f', atOrBeforeRow: 5 })
  expect(plans.length).toBeGreaterThanOrEqual(2)
  expect(plans.some((plan) => plan.includes('USE TEMP B-TREE FOR ORDER BY'))).toBe(false)
})

test('the memory snapshot index returns the latest position at a shared row cursor', async () => {
  const store = memoryEventStore()
  for (const position of [1, 2, 3])
    await store.putSnapshot?.({
      streamId: 's',
      fingerprint: 'f',
      rowCursor: 1,
      position,
      chunkCount: position,
      state: { position },
    })
  expect(
    (await store.latestSnapshot?.({ streamId: 's', fingerprint: 'f', atOrBeforeRow: 1 }))?.position,
  ).toBe(3)
})

test('countingEventStore counts snapshot and message-index probes, not only read calls', async () => {
  const inner = memoryEventStore()
  await inner.putMessage?.({
    streamId: 's',
    fingerprint: 'f',
    messageId: 'm',
    rowCursor: 0,
    position: 0,
    chunkCount: 0,
  })
  await inner.putSnapshot?.({
    streamId: 's',
    fingerprint: 'f',
    rowCursor: 0,
    position: 0,
    chunkCount: 0,
    state: {},
  })
  const store = countingEventStore(inner)
  await store.messages?.({ streamId: 's', fingerprint: 'f', limit: 1 })
  await store.snapshotAt?.({ streamId: 's', fingerprint: 'f', rowCursor: 0, position: 0 })
  expect(store.rowsRead()).toBeGreaterThan(0)
})
