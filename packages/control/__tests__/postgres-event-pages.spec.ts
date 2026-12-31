import { describe, expect, it } from 'bun:test'
import {
  canonicalJson,
  chainHash,
  ECompactionAnchor,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'
import pg from 'pg'

import type { ReadEventsByBytesParams } from '../src/port'
import { PostgresControlStore } from '../src/postgres'
import { readEventsByBytesIn } from '../src/postgres/postgres-threads'
import {
  appendBodies,
  makeHarness,
  said,
  seedGranted,
  T0,
  THREAD,
} from '../src/testing/conformance/support'

const testDb = useTestDatabase()

const worldOf = async () => {
  const store = new PostgresControlStore(testDb().db)
  const harness = makeHarness(store)
  const epoch = await seedGranted(harness)
  const { events } = await appendBodies({
    harness,
    epoch,
    bodies: [said('漢😀'.repeat(4_000)), said('short'), said('last')],
  })
  return { store, events, plane: harness.plane }
}

type SegmentRead = Omit<ReadEventsByBytesParams, 'threadId'>

const mixedBody = (index: number): RecordEventBody => {
  if (index % 3 === 0) return { type: 'fact-recorded', key: `k${index}`, kind: 'note' }
  if (index % 5 === 0) {
    return { type: 'input-posted', inboxId: index, kind: 'message', postedAt: T0, text: 'p' }
  }
  return said('m'.repeat(index))
}

const seedThread = async (bodies: readonly RecordEventBody[]) => {
  const harness = makeHarness(new PostgresControlStore(testDb().db))
  const epoch = await seedGranted(harness)
  return (await appendBodies({ harness, epoch, bodies })).events
}

const expectedRead = (events: readonly RecordEvent[], read: SegmentRead) => {
  const matched = events
    .filter((event) =>
      read.segments.some(
        (segment) =>
          event.seq >= segment.fromSeq &&
          event.seq <= segment.throughSeq &&
          (segment.onlyTypes?.includes(event.type) ?? true),
      ),
    )
    .filter((event) => read.onlySeqs?.includes(event.seq) ?? true)
    .filter((event) => !(read.excludeTypes?.includes(event.type) ?? false))
    .slice(0, read.limit)
  let bytes = 0
  const kept = matched.filter((event, index) => {
    bytes += Buffer.byteLength(canonicalJson(event))
    return index === 0 || bytes <= read.maxBytes
  })
  return {
    rows: kept.map((event) => ({ seq: event.seq, hash: chainHash(event) })),
    stoppedEarly: kept.length < matched.length,
  }
}

const segmentRead = async (read: SegmentRead) => {
  const page = await testDb().db.transaction((tx) =>
    readEventsByBytesIn({ tx, threadId: THREAD, ...read }),
  )
  return {
    rows: page.rows.map(({ seq, hash }) => ({ seq, hash })),
    stoppedEarly: page.stoppedEarly,
  }
}

type PlanNode = {
  'Node Type': string
  'Index Name'?: string
  'Actual Loops': number
  'Rows Removed by Filter'?: number
  Plans?: PlanNode[]
}

const executedNodes = (node: PlanNode): PlanNode[] => [
  ...(node['Actual Loops'] > 0 ? [node] : []),
  ...(node.Plans ?? []).flatMap(executedNodes),
]

const explainSegmentRead = async (read: SegmentRead) => {
  const prototype = pg.Client.prototype as unknown as { query: (...args: unknown[]) => unknown }
  const original = prototype.query
  const sent: { text: string; values: unknown[] }[] = []
  prototype.query = function (this: unknown, ...args: unknown[]) {
    const [query, values] = args as [string | { text: string; values?: unknown[] }, unknown[]?]
    sent.push(
      typeof query === 'string'
        ? { text: query, values: values ?? [] }
        : { text: query.text, values: query.values ?? values ?? [] },
    )
    return Reflect.apply(original, this, args)
  }
  try {
    await segmentRead(read)
  } finally {
    prototype.query = original
  }
  const statement = sent.find(({ text }) => text.includes('"Event"'))
  if (statement === undefined) throw new Error('the segment read sent no statement')
  const { rows } = await testDb().pool.query<{ 'QUERY PLAN': [{ Plan: PlanNode }] }>(
    `EXPLAIN (ANALYZE, FORMAT JSON) ${statement.text}`,
    statement.values,
  )
  const nodes = executedNodes(rows[0]!['QUERY PLAN'][0].Plan)
  return {
    indexes: [...new Set(nodes.flatMap((node) => node['Index Name'] ?? []))],
    sequentialScans: nodes.filter((node) => node['Node Type'] === 'Seq Scan').length,
    rowsFilteredOut: nodes.reduce((sum, node) => sum + (node['Rows Removed by Filter'] ?? 0), 0),
  }
}

describe('Postgres event page reads', () => {
  it('selects only seq and hash for a cursor in one query', async () => {
    const { plane, events } = await worldOf()
    const counter = countQueries()
    const cursor = await plane.readEventCursor({ threadId: THREAD, seq: 1 })
    const statements = counter.stop().filter((sql) => sql.toLowerCase().includes('select'))
    expect(cursor).toEqual({ seq: 1, hash: chainHash(events[0]!) })
    expect(statements).toHaveLength(1)
    expect(statements[0]).toContain('"hash"')
    expect(statements[0]).not.toContain('canonical')
  })

  it('returns only the bounded prefix from one SQL statement and reports truncation', async () => {
    const { store, events } = await worldOf()
    const counter = countQueries()
    const page = await store.transact(async (tx) => {
      if (tx.readEventsByBytes === undefined) throw new Error('missing byte-prefix reader')
      return tx.readEventsByBytes({
        threadId: THREAD,
        segments: [{ fromSeq: 1, throughSeq: 3 }],
        limit: 3,
        maxBytes: Buffer.byteLength(canonicalJson(events[0])),
      })
    })
    const statements = counter.stop().filter((sql) => sql.includes('"Event"'))
    expect(statements).toHaveLength(1)
    expect(page.rows.map((row) => row.seq)).toEqual([1])
    expect(page.stoppedEarly).toBe(true)
    expect(page.rows[0]?.hash).toBe(chainHash(events[0]!))
  })

  it('applies the type and row limits before the byte bound', async () => {
    const { store } = await worldOf()
    const page = await store.transact(async (tx) => {
      if (tx.readEventsByBytes === undefined) throw new Error('missing byte-prefix reader')
      return tx.readEventsByBytes({
        threadId: THREAD,
        segments: [{ fromSeq: 2, throughSeq: 3, onlyTypes: ['user-said'] }],
        limit: 1,
        maxBytes: 100_000,
      })
    })
    expect(page.rows.map((row) => row.seq)).toEqual([2])
    expect(page.stoppedEarly).toBe(false)
    const empty = await store.transact(async (tx) => {
      if (tx.readEventsByBytes === undefined) throw new Error('missing byte-prefix reader')
      return tx.readEventsByBytes({
        threadId: THREAD,
        segments: [{ fromSeq: 1, throughSeq: 3, onlyTypes: [] }],
        limit: 3,
        maxBytes: 1,
      })
    })
    expect(empty).toEqual({ rows: [], stoppedEarly: false })
  })

  it('reads a thread with many summaries in one SQL statement', async () => {
    const harness = makeHarness(new PostgresControlStore(testDb().db))
    const epoch = await seedGranted(harness)
    const summaryOf = (fromSeq: number): RecordEventBody => ({
      type: 'history-summarised',
      fromSeq,
      throughSeq: fromSeq + 1,
      anchor: ECompactionAnchor.Prefix,
      summary: `summary from ${fromSeq}`,
    })
    await appendBodies({
      harness,
      epoch,
      bodies: [1, 4, 7, 10].flatMap((fromSeq) => [
        said(`ask ${fromSeq}`),
        said(`more ${fromSeq}`),
        summaryOf(fromSeq),
      ]),
    })

    const counter = countQueries()
    const page = await harness.plane.readEvents({
      threadId: THREAD,
      afterSeq: 0,
      limit: 100,
      visible: true,
      maxBytes: 1_000_000,
    })

    expect(counter.stop().filter((sql) => sql.includes('"Event"'))).toHaveLength(1)
    expect(page.events.map((event) => event.seq)).toEqual([3, 6, 9, 12])
    expect(page.next).toBeUndefined()
  })

  it('reads a typed segment through the type index without walking the segment', async () => {
    await seedThread(
      Array.from({ length: 2_000 }, (_, index): RecordEventBody => {
        if (index % 200 === 0) return { type: 'fact-recorded', key: `k${index}`, kind: 'note' }
        return said(`m${index}`)
      }),
    )
    await testDb().pool.query('ANALYZE "Event"')

    const plan = await explainSegmentRead({
      segments: [{ fromSeq: 1, throughSeq: 2_000, onlyTypes: ['fact-recorded'] }],
      limit: 1_000,
      maxBytes: 1_000_000,
    })

    expect(plan).toEqual({
      indexes: ['V2Event_threadId_type_seq_idx'],
      sequentialScans: 0,
      rowsFilteredOut: 0,
    })
  })

  it('returns the same rows for every mix of segments, filters and bounds', async () => {
    const events = await seedThread(Array.from({ length: 30 }, (_, index) => mixedBody(index)))
    const typedBytes = events
      .slice(10, 20)
      .filter((event) => event.type === 'user-said')
      .slice(0, 2)
      .reduce((sum, event) => sum + Buffer.byteLength(canonicalJson(event)), 0)
    const mixed: SegmentRead['segments'] = [
      { fromSeq: 1, throughSeq: 10 },
      { fromSeq: 11, throughSeq: 20, onlyTypes: ['user-said', 'fact-recorded', 'user-said'] },
      { fromSeq: 21, throughSeq: 22, onlyTypes: [] },
      { fromSeq: 23, throughSeq: 30, onlyTypes: ['input-posted', 'user-said'] },
    ]
    const unbounded = { segments: mixed, limit: 100, maxBytes: 1_000_000 }
    const reads: SegmentRead[] = [
      unbounded,
      { ...unbounded, excludeTypes: ['fact-recorded'] },
      { ...unbounded, excludeTypes: ['user-said', 'fact-recorded', 'input-posted'] },
      { ...unbounded, onlySeqs: [2, 13, 14, 21, 24, 26] },
      { ...unbounded, onlySeqs: [] },
      { ...unbounded, limit: 14 },
      { ...unbounded, segments: mixed.slice(1), limit: 3 },
      { ...unbounded, segments: mixed.slice(1), maxBytes: typedBytes },
      { ...unbounded, segments: mixed.slice(2, 3) },
    ]

    for (const read of reads) {
      expect(await segmentRead(read)).toEqual(expectedRead(events, read))
    }
  })
})
