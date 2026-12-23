import { expect, test } from 'bun:test'

import type { RemoteStoredEvent } from '../../remote/types'
import { countingEventStore, memoryEventStore } from '../../streams/memory'
import { assistant } from './resume-fixture'
import { STEPPED, stepMarker } from './step-fixture'
import {
  appendProjection,
  messagesBefore,
  resumePointOfStore,
  storeFingerprintOf,
} from '../resume-store'
import { resumableRoute } from '../resume-route'

const STEPS = 30
const TOTAL = STEPS * 3

/** A log whose durable rows arrived without a single chunk: every step is a row and two markers. */
const logOf = (): RemoteStoredEvent[] => {
  const rows: RemoteStoredEvent[] = []
  for (let step = 0; step < STEPS; step += 1) {
    rows.push(stepMarker({ cursor: rows.length + 1000, kind: 'step-start', step }))
    rows.push(assistant(step + 1, `step ${String(step)}`, 'r1'))
    rows.push(stepMarker({ cursor: rows.length + 1000, kind: 'step-end', step }))
  }
  return rows
}

const storeOf = async (batch: number) => {
  const inner = memoryEventStore()
  const rows = logOf()
  const stored = rows.map((row) => ({ id: `e${String(row.cursor)}`, event: row.event }))
  for (let at = 0; at < stored.length; at += batch)
    await appendProjection({
      store: inner,
      streamId: 's',
      rows: stored.slice(at, at + batch),
      options: STEPPED,
    })
  return countingEventStore(inner)
}

const ids = Array.from({ length: STEPS }, (_, step) => `r1#${String(step)}`)

for (const batch of [TOTAL, 3, 1])
  test(`every step reaches the message index when no chunk arrived (batches of ${String(batch)})`, async () => {
    const store = await storeOf(batch)
    const entries = await store.messages?.({
      streamId: 's',
      fingerprint: storeFingerprintOf(STEPPED),
      limit: TOTAL,
    })
    expect(entries?.map((entry) => entry.messageId)).toEqual(ids)
  })

test('a reload of the last step reads a handful of rows, not the whole log', async () => {
  const store = await storeOf(TOTAL)
  store.resetRowsRead()
  const point = await resumePointOfStore({ store, streamId: 's', last: 1, options: STEPPED })
  expect(point.messages.map((message) => message.id)).toEqual(['r1#29'])
  expect(store.rowsRead()).toBeLessThanOrEqual(16)
})

test('a reconnect inside the open step reads only that step', async () => {
  const store = await storeOf(3)
  const point = await resumePointOfStore({ store, streamId: 's', last: 1, options: STEPPED })
  const route = resumableRoute({ store, streamId: 's', options: STEPPED, follow: false })
  store.resetRowsRead()
  const body = await (
    await route(new Request('https://x.test', { headers: { 'Last-Event-ID': point.resumeFrom } }))
  ).text()
  expect(body).toContain('step 29')
  expect(body).not.toContain('step 28')
  expect(store.rowsRead()).toBeLessThanOrEqual(16)
})

test('scroll-back pages the steps before the last one', async () => {
  const store = await storeOf(3)
  const before = await messagesBefore({
    store,
    streamId: 's',
    before: 'r1#29',
    limit: 5,
    options: STEPPED,
  })
  expect(before.map((message) => message.id)).toEqual(ids.slice(-6, -1))
})
