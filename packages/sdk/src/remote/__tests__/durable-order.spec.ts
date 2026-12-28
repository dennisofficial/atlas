import { expect, test } from 'bun:test'

import { redactValues } from '../../redact'
import type { Redact } from '../../redact'
import { durableEventSink } from '../durable-sink'
import { MAX_BATCH_BYTES } from '../http'
import type { DurableLogRow, RemoteBatch, RemoteEvent } from '../types'

const LATENCY_MS = 15
const STEPS = 6

const labelOf = (event: RemoteEvent): string => {
  if (event.seq !== undefined) return `row ${event.seq}`
  const { step } = event.key as { step: number }
  const chunk = event.chunk as { type: string } | undefined
  return `${chunk?.type ?? event.type} ${step}`
}

const slowRun = async (args: { redact?: Redact | undefined }) => {
  const log: DurableLogRow[] = []
  const emitted: string[] = []
  const batches: RemoteBatch[] = []
  const sink = durableEventSink({
    url: 'https://x.test/events',
    streamId: 's',
    agent: { history: async ({ after = 0 } = {}) => log.filter((row) => row.seq > after) },
    ...(args.redact === undefined ? {} : { redact: args.redact }),
    fetch: async (_url, init) => {
      const batch = JSON.parse(String(init?.body)) as RemoteBatch
      await Bun.sleep(LATENCY_MS)
      batches.push(batch)
      return Response.json({ stored: true })
    },
  })
  const live = (event: Record<string, unknown>): void => {
    emitted.push(labelOf(event as RemoteEvent))
    sink.push(event as RemoteEvent)
  }
  const stored = (type: string, body: Record<string, unknown>): void => {
    const seq = log.length + 1
    const row = { id: `row-${seq}`, seq, threadId: 't', runId: 'r1', type, ...body }
    log.push(row)
    emitted.push(`row ${seq}`)
    sink.push({ type: 'event', event: row })
  }
  for (let step = 0; step < STEPS; step += 1) {
    const key = { runId: 'r1', step, attempt: 0 }
    const callId = `c${step}`
    live({ type: 'step-start', key })
    live({ type: 'chunk', key, chunk: { type: 'text-start', id: 't' } })
    live({ type: 'chunk', key, chunk: { type: 'text-delta', id: 't', text: `say ${step}` } })
    await Bun.sleep(2)
    live({ type: 'chunk', key, chunk: { type: 'text-end', id: 't' } })
    stored('assistant-said', { parts: [{ type: 'text', text: `say ${step}` }] })
    stored('tool-called', { callId, name: 'bash', input: {} })
    live({ type: 'step-end', key })
    await Bun.sleep(2)
    stored('tool-result', { callId, name: 'bash', output: {} })
  }
  await sink.close()
  const posted = batches.flatMap((batch) => batch.events.map(labelOf))
  return { posted, emitted, batches, stats: sink.stats() }
}

test('a slow receiver gets rows and live events in the order the agent emitted them', async () => {
  const run = await slowRun({})
  expect(run.posted).toEqual(run.emitted)
  expect(run.stats).toMatchObject({ dropped: 0, pending: 0, cursor: STEPS * 3 })
})

test('a redactor that holds a live block back does not hold back the rows before it', async () => {
  const run = await slowRun({ redact: redactValues(['OTHER_SECRET']) })
  const merged = run.posted.filter((label, index) => label !== run.posted[index - 1])
  expect(merged).toEqual(run.emitted)
})

test('a slow receiver gets what waited in one batch, so the sink keeps up with the agent', async () => {
  const run = await slowRun({})
  expect(run.batches.length).toBeLessThan(STEPS * 2)
})

test('a live event too large for the receiver is dropped and holds nothing back', async () => {
  const posted: string[] = []
  const rows = [1, 2].map((seq) => ({
    id: `row-${seq}`,
    seq,
    threadId: 't',
    type: seq === 1 ? 'user-said' : 'assistant-said',
    ...(seq === 1 ? { text: 'hi' } : { parts: [] }),
  }))
  const log: DurableLogRow[] = []
  const sink = durableEventSink({
    url: 'https://x.test/events',
    streamId: 's',
    intervalMs: 0,
    maxBufferBytes: MAX_BATCH_BYTES * 2,
    maxEventBytes: MAX_BATCH_BYTES * 2,
    maxStringBytes: MAX_BATCH_BYTES * 2,
    policy: { includeUserMessages: false },
    agent: { history: async ({ after = 0 } = {}) => log.filter((row) => row.seq > after) },
    fetch: async (_url, init) => {
      if (String(init?.body).length > MAX_BATCH_BYTES) return new Response(null, { status: 400 })
      posted.push(...(JSON.parse(String(init?.body)) as RemoteBatch).events.map(labelOf))
      return Response.json({ stored: true })
    },
  })
  const add = (row: DurableLogRow): void => {
    log.push(row)
    sink.push({ type: 'event', event: row })
  }
  const text = 'x'.repeat(MAX_BATCH_BYTES + 10)
  add(rows[0]!)
  sink.push({
    type: 'chunk',
    key: { runId: 'r1', step: 0, attempt: 0 },
    chunk: { type: 'text-delta', id: 't', text },
  })
  add(rows[1]!)
  await sink.close({ timeoutMs: 200 })
  expect(posted.at(-1)).toBe('row 2')
  expect(sink.stats()).toMatchObject({ cursor: 2, pending: 0, dropped: 1 })
})

test('a row that lands mid-block waits for the block the redactor still holds', async () => {
  const log: DurableLogRow[] = []
  const posted: string[] = []
  const sink = durableEventSink({
    url: 'https://x.test/events',
    streamId: 's',
    intervalMs: 0,
    redact: redactValues(['OTHER_SECRET']),
    agent: { history: async ({ after = 0 } = {}) => log.filter((row) => row.seq > after) },
    fetch: async (_url, init) => {
      const batch = JSON.parse(String(init?.body)) as RemoteBatch
      posted.push(...batch.events.map(labelOf))
      return Response.json({ stored: true })
    },
  })
  const key = { runId: 'r1', step: 0, attempt: 0 }
  const add = (seq: number): void => {
    const row = { id: `row-${seq}`, seq, threadId: 't', type: 'assistant-said', parts: [] }
    log.push(row)
    sink.push({ type: 'event', event: row })
  }
  add(1)
  sink.push({ type: 'chunk', key, chunk: { type: 'text-delta', id: 't', text: 'OTHER' } })
  add(2)
  await sink.flush()
  expect(posted).toEqual(['row 1'])
  sink.push({ type: 'step-end', key })
  await sink.close()
  expect(posted).toEqual(['row 1', 'text-delta 0', 'row 2', 'step-end 0'])
})
