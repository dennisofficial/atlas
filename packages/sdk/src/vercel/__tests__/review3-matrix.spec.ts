import { expect, test } from 'bun:test'
import { Database } from 'bun:sqlite'
import type { UIMessage } from 'ai'

import { ECrashedCall, settleCrashedCalls } from '@dltech/atlas-agent'
import { eventBodySchema, toCallId, toRunId, toThreadId } from '@dltech/atlas-core'

import { memoryEventStore } from '../../streams/memory'
import { ESqlDialect, sqlEventStore } from '../../streams/sql'
import type { RemoteEventStore, StoreRow } from '../../streams/port'
import { resumableRoute } from '../resume-route'
import { appendProjection, messagesBefore, resumePointOfStore } from '../resume-store'
import { matrixRows, redactingOptions } from './resume-matrix-rows'
import { call, chunk, result, storedRow, turnEnd } from './resume-fixture'
import {
  bytesBody,
  chatOf,
  cutBody,
  fakeFetch,
  frameEnds,
} from '../../remote/__tests__/chat-fixture'
import { sqliteRuntime } from '../../runtime/sqlite'
import { SdkRecord } from '../../store-record'
import { RandomIds } from '../../ids'

const options = redactingOptions

const crashRows = async (): Promise<StoreRow[]> => {
  const runtime = sqliteRuntime(':memory:')
  const threadId = toThreadId('crash-thread')
  const ids = new RandomIds()
  const record = new SdkRecord({
    ids,
    store: { load: (id) => runtime.load(id), append: async () => {} },
    bodySchema: eventBodySchema,
  })
  const lease = await runtime.claim(threadId)
  record.bind({ threadId, lease })
  await record.append({
    threadId,
    runId: toRunId('crashed'),
    drafts: [
      {
        type: 'tool-called',
        name: 'write',
        callId: toCallId('crash-call'),
        input: { path: 'a' },
        ordinal: 0,
      },
      { type: 'tool-dispatched', callId: toCallId('crash-call'), name: 'write' },
    ],
  })
  await settleCrashedCalls({ record, ids, threadId, settleOf: () => ECrashedCall.Interrupt })
  const rows = (await runtime.load(threadId)) as Array<{ id: string; type: string }>
  await lease.release()
  await runtime.close()
  return rows.map((row) => ({ id: row.id, event: row as never }))
}

const logOf = async (): Promise<StoreRow[]> =>
  [
    ...matrixRows,
    turnEnd(41, 'completed', 'r10'),
    call(42, 'write', 'denied', 'denial'),
    storedRow(43, { type: 'approval-requested', callId: 'denied', reason: 'approve?' }, 'denial'),
    turnEnd(44, 'paused', 'denial'),
    storedRow(45, { type: 'approval-answered', callId: 'denied', approved: false }, 'denial'),
    storedRow(46, { type: 'tool-denied', callId: 'denied', name: 'write' }, 'denial'),
    turnEnd(47, 'completed', 'denial'),
    chunk(
      48,
      { type: 'tool-call', name: 'bash', callId: 'live-call', input: { command: 'true' } },
      'live-tools',
    ),
    call(49, 'bash', 'live-call', 'live-tools'),
    result(50, 'bash', 'live-call', 'live-tools'),
    turnEnd(51, 'completed', 'live-tools'),
  ]
    .map((row, i) => ({ id: row.event.id ?? `live-${String(i)}`, event: row.event }))
    .concat(await crashRows())

const bytesOf = async (args: { store: RemoteEventStore; request?: Request }) =>
  new Uint8Array(
    await (
      await resumableRoute({ store: args.store, streamId: 's', follow: false, options })(
        args.request ?? new Request('https://x.test'),
      )
    ).arrayBuffer(),
  )

const chatOfStore = (args: {
  store: RemoteEventStore
  cut?: number
  messages?: UIMessage[]
  resumeFrom?: string
}) => {
  let served = 0
  const fake = fakeFetch(async (request) => {
    const bytes = await bytesOf({ store: args.store, request })
    return served++ === 0 && args.cut !== undefined ? cutBody(bytes, args.cut) : bytesBody(bytes)
  })
  return chatOf({ fake, messages: args.messages, resumeFrom: args.resumeFrom })
}

const storeOf = (kind: 'memory' | 'sqlite'): RemoteEventStore => {
  if (kind === 'memory') return memoryEventStore()
  const db = new Database(':memory:')
  return sqlEventStore({
    dialect: ESqlDialect.Sqlite,
    query: async (sql, values = []) => db.query(sql).all(...values) as Record<string, unknown>[],
  })
}

for (const kind of ['memory', 'sqlite'] as const) {
  test(`${kind}: real AbstractChat reconnects at every frame in the full mixed log`, async () => {
    const rows = await logOf()
    const store = storeOf(kind)
    await appendProjection({ store, streamId: 's', rows, options })
    const baseline = chatOfStore({ store }).chat
    await baseline.resumeStream()
    const bytes = await bytesOf({ store })
    for (const cut of [0, ...frameEnds(bytes)].filter((cut) => cut < bytes.byteLength)) {
      const { chat } = chatOfStore({ store, cut })
      await chat.resumeStream()
      await chat.resumeStream()
      expect({ cut, status: chat.status, messages: chat.messages }).toEqual({
        cut,
        status: 'ready',
        messages: baseline.messages,
      })
    }
  })

  test(`${kind}: real AbstractChat reloads at every prefix of the full mixed log`, async () => {
    const rows = await logOf()
    const whole = storeOf(kind)
    await appendProjection({ store: whole, streamId: 's', rows, options })
    const baseline = chatOfStore({ store: whole }).chat
    await baseline.resumeStream()
    for (let prefix = 0; prefix <= rows.length; prefix++) {
      const store = storeOf(kind)
      await appendProjection({ store, streamId: 's', rows: rows.slice(0, prefix), options })
      const point = await resumePointOfStore({ store, streamId: 's', last: 100, options })
      await appendProjection({ store, streamId: 's', rows: rows.slice(prefix), options })
      const { chat } = chatOfStore({
        store,
        messages: point.messages,
        resumeFrom: point.resumeFrom,
      })
      await chat.resumeStream()
      expect({ prefix, status: chat.status, messages: chat.messages }).toEqual({
        prefix,
        status: 'ready',
        messages: baseline.messages,
      })
    }
  })

  test(`${kind}: reload and all older pages equal the whole log at every coverage cursor`, async () => {
    const rows = await logOf()
    const inner = storeOf(kind)
    await appendProjection({ store: inner, streamId: 's', rows, options })
    const baseline = chatOfStore({ store: inner }).chat
    await baseline.resumeStream()
    const failures: Array<{ coverage: number; ids: string[] }> = []
    for (let coverage = 0; coverage <= rows.length; coverage++) {
      const store = { ...inner, coverage: async () => coverage }
      const point = await resumePointOfStore({ store, streamId: 's', last: 2, options })
      let rebuilt = point.messages
      for (let page = 0; page <= baseline.messages.length; page++) {
        const before = rebuilt[0]?.id
        if (before === undefined) break
        const older = await messagesBefore({ store, streamId: 's', before, limit: 2, options })
        if (older.length === 0) break
        rebuilt = [...older, ...rebuilt]
      }
      if (
        !Bun.deepEquals(
          JSON.parse(JSON.stringify(rebuilt)),
          JSON.parse(JSON.stringify(baseline.messages)),
        )
      )
        failures.push({ coverage, ids: rebuilt.map((message) => message.id) })
    }
    expect(failures.map((failure) => failure.coverage)).toEqual([])
  })
}
