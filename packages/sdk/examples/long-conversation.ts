import { appendProjection, resumableRoute, resumePointOfStore } from '@byatlas/agent-sdk/remote'
import { countingEventStore, memoryEventStore } from '@byatlas/agent-sdk/store'

const streamId = 'long'
const TOTAL = 20_000
const MESSAGES = 50
const PER_MESSAGE = 40

const row = (seq: number, type: string, runId: string, extra: Record<string, unknown> = {}) => ({
  id: `e${String(seq)}`,
  event: {
    id: `e${String(seq)}`,
    seq,
    type,
    runId,
    threadId: streamId,
    depth: 0,
    epoch: 0,
    at: '2026-12-20T00:00:00Z',
    prevHash: 'h',
    ...extra,
  } as never,
})

const log = () => {
  const rows = [row(1, 'tool-called', 'filler', { name: 'bash', callId: 'c-filler', input: {} })]
  let seq = 1
  const filler = TOTAL - 1 - MESSAGES * (PER_MESSAGE * 2 + 1)
  for (let index = 0; index < filler; index += 1)
    rows.push(
      row((seq += 1), 'tool-result', 'filler', {
        name: 'bash',
        callId: 'c-filler',
        output: 'ok',
      }),
    )
  for (let message = 0; message < MESSAGES; message += 1) {
    const runId = `m${String(message)}`
    const callId = `c-${runId}`
    rows.push(row((seq += 1), 'assistant-said', runId, { parts: [{ type: 'text', text: runId }] }))
    for (let index = 0; index < PER_MESSAGE; index += 1) {
      rows.push(row((seq += 1), 'tool-called', runId, { name: 'bash', callId, input: {} }))
      rows.push(row((seq += 1), 'tool-result', runId, { name: 'bash', callId, output: 'ok' }))
    }
  }
  return rows
}

const store = countingEventStore(memoryEventStore())
const options = { includeToolResults: true }
await appendProjection({ store, streamId, rows: log(), options })

store.resetRowsRead()
const reload = await resumePointOfStore({ store, streamId, last: 10, options })
if (reload.messages.length !== 10)
  throw new Error(`reload drew ${String(reload.messages.length)} of 10 messages`)
const textOf = (message: (typeof reload.messages)[number]): string =>
  message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('')
const last = reload.messages.at(-1)
if (last === undefined || textOf(last) !== `m${String(MESSAGES - 1)}`)
  throw new Error('reload did not draw the last message')
console.log(`reload of 10 messages read ${String(store.rowsRead())} rows of ${String(TOTAL)}`)

store.resetRowsRead()
const route = resumableRoute({ store, streamId, options, follow: false })
const response = await route(
  new Request('https://app.example.com/api/chat/long/stream', {
    headers: { 'Last-Event-ID': reload.resumeFrom },
  }),
)
const frames = (await response.text()).split('\n\n').flatMap((frame) => {
  const data = /^data: (.*)$/m.exec(frame)?.[1]
  return data === undefined || data === '[DONE]' ? [] : [JSON.parse(data) as never]
})
const delta = frames.flatMap((chunk) =>
  (chunk as { type?: string; delta?: string }).type === 'text-delta'
    ? [(chunk as { delta?: string }).delta ?? '']
    : [],
)
if (delta.join('') !== `m${String(MESSAGES - 1)}`)
  throw new Error(`reconnect drew ${JSON.stringify(delta.join(''))}`)
console.log(
  `reconnect read ${String(store.rowsRead())} rows and drew ${String(frames.length)} frames`,
)

const stepped = { ...options, messagePer: 'step' as const }
await appendProjection({ store, streamId: 'long-steps', rows: log(), options: stepped })

store.resetRowsRead()
const byStep = await resumePointOfStore({
  store,
  streamId: 'long-steps',
  last: 10,
  options: stepped,
})
console.log(
  `reload of 10 steps read ${String(store.rowsRead())} rows of ${String(TOTAL)} and drew ${String(byStep.messages.length)} messages`,
)
