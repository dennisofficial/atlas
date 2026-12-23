import { expect, test } from 'bun:test'

import { appendProjection, resumePointOfStore } from '../resume-store'
import type { RemoteEvent } from '../../remote/types'
import type { RemoteEventStore, StoreRow } from '../../streams/port'
import { countingEventStore } from '../../streams/counting'
import { memoryEventStore } from '../../streams/memory'

const OPTIONS = { includeToolInputs: true, includeToolResults: true, includeReasoning: true }
const AT = '2026-12-23T00:00:00.000Z'

const rowOf = (seq: number, body: Record<string, unknown>): StoreRow => ({
  id: `r${seq}`,
  event: {
    id: `r${seq}`,
    seq,
    threadId: 't',
    runId: 'turn-1',
    depth: 0,
    at: AT,
    ...body,
  } as unknown as RemoteEvent,
})

const said = (seq: number): StoreRow =>
  rowOf(seq, { type: 'assistant-said', parts: [{ type: 'text', text: `step ${seq}` }] })

const turnEnd = (seq: number): StoreRow =>
  rowOf(seq, { type: 'turn-end', outcome: { status: 'completed', runId: 'turn-1' } })

const toolSteps = (seq: number): StoreRow[] => [
  rowOf(seq, { type: 'tool-called', name: 'bash', callId: `c${seq}`, input: { command: 'true' } }),
  rowOf(seq + 1, { type: 'tool-result', name: 'bash', callId: `c${seq}`, output: 'ok' }),
]

const loadedIn = async (args: {
  rows: readonly StoreRow[]
  last: number
}): Promise<{
  ms: number
  messages: Awaited<ReturnType<typeof resumePointOfStore>>['messages']
}> => {
  const store: RemoteEventStore = memoryEventStore()
  await appendProjection({ store, streamId: 's', rows: args.rows, options: OPTIONS })
  const counted = countingEventStore(store)
  const started = performance.now()
  const { messages } = await resumePointOfStore({
    store: counted,
    streamId: 's',
    last: args.last,
    options: OPTIONS,
  })
  return { ms: performance.now() - started, messages }
}

test('a reload of one long turn is linear in its rows', async () => {
  const ROWS = 20_000
  const rows = Array.from({ length: ROWS - 1 }, (_, index) => said(index + 1))
  rows.push(turnEnd(ROWS))

  const { ms, messages } = await loadedIn({ rows, last: 1 })

  expect(messages.length).toBe(1)
  expect(messages[0]?.parts.length).toBe(ROWS - 1)
  expect(ms).toBeLessThan(5_000)
}, 120_000)

test('a reload of one long turn of tool steps is linear in its rows', async () => {
  const STEPS = 2_000
  const rows: StoreRow[] = []
  for (let step = 1; step <= STEPS; step += 1) rows.push(...toolSteps(step * 2 - 1))
  rows.push(turnEnd(STEPS * 2 + 1))

  const { ms, messages } = await loadedIn({ rows, last: 1 })

  expect(messages.length).toBe(1)
  expect(messages[0]?.parts.length).toBe(STEPS)
  expect(ms).toBeLessThan(3_000)
}, 120_000)
