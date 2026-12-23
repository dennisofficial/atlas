import { expect, test } from 'bun:test'
import type { UIMessage, UIMessageChunk } from 'ai'

import type { RecordEvent } from '@dltech/atlas-core'

import { EAgentStatus } from '../../lifecycle'

import { projectChat } from '../../vercel/chat-projection'
import { resumableRoute } from '../../vercel/resume-route'
import { appendProjection, messagesBefore, resumePointOfStore } from '../../vercel/resume-store'
import type { UiStreamOptions } from '../../vercel/ui-chunks'
import { countingEventStore, memoryEventStore } from '../memory'
import type { StoreRow } from '../port'

const STEPS = 5_000
const PER_STEP = 10
const OPEN_ROWS = 4
const RECENT = 20
const PROBES = 64
const OPTIONS: UiStreamOptions = { messagePer: 'step', includeToolResults: true }

const row = (args: { seq: number; type: string; extra?: Record<string, unknown> }): StoreRow => ({
  id: `e${String(args.seq)}`,
  event: {
    id: `e${String(args.seq)}`,
    seq: args.seq,
    type: args.type,
    runId: 'long',
    threadId: 't1',
    depth: 0,
    epoch: 0,
    at: '2026-12-20T00:00:00Z',
    prevHash: 'h',
    ...args.extra,
  } as never,
})

const logOf = (): StoreRow[] => {
  let seq = 0
  const rows: StoreRow[] = []
  for (let step = 0; step < STEPS - 1; step += 1) {
    rows.push(
      row({
        seq: (seq += 1),
        type: 'assistant-said',
        extra: { parts: [{ type: 'text', text: `step ${String(step)}` }] },
      }),
    )
    for (let call = 0; call < 4; call += 1)
      rows.push(
        row({
          seq: (seq += 1),
          type: 'tool-called',
          extra: { name: 'bash', callId: `c${String(step)}-${String(call)}`, input: { n: call } },
        }),
      )
    for (let call = 0; call < 4; call += 1)
      rows.push(
        row({
          seq: (seq += 1),
          type: 'tool-result',
          extra: { name: 'bash', callId: `c${String(step)}-${String(call)}`, output: 'ok' },
        }),
      )
    rows.push(
      row({ seq: (seq += 1), type: 'nudge', extra: { text: 'keep going', lifetimeSteps: 2 } }),
    )
  }
  const open = STEPS - 1
  rows.push(
    row({
      seq: (seq += 1),
      type: 'assistant-said',
      extra: { parts: [{ type: 'text', text: 'still working' }] },
    }),
    row({
      seq: (seq += 1),
      type: 'tool-called',
      extra: { name: 'bash', callId: 'open-1', input: {} },
    }),
    row({
      seq: (seq += 1),
      type: 'tool-called',
      extra: { name: 'bash', callId: `c${String(open)}-open`, input: {} },
    }),
    row({
      seq: (seq += 1),
      type: 'tool-result',
      extra: { name: 'bash', callId: 'open-1', output: 'ok' },
    }),
  )
  return rows
}

const TOTAL = (STEPS - 1) * PER_STEP + OPEN_ROWS

const storeWithLog = async () => {
  const inner = memoryEventStore()
  const rows = logOf()
  for (let at = 0; at < rows.length; at += 500)
    await appendProjection({
      store: inner,
      streamId: 's',
      rows: rows.slice(at, at + 500),
      options: OPTIONS,
    })
  return { store: countingEventStore(inner), rows }
}

const framesOf = async (args: {
  store: ReturnType<typeof countingEventStore>
  token?: string | undefined
}): Promise<UIMessageChunk[]> => {
  const route = resumableRoute({
    store: args.store,
    streamId: 's',
    options: OPTIONS,
    follow: false,
  })
  const request = new Request('https://atlas.test/stream', {
    headers: args.token === undefined ? {} : { 'Last-Event-ID': args.token },
  })
  const body = await (await route(request)).text()
  return body.split('\n\n').flatMap((frame) => {
    const data = /^data: (.*)$/m.exec(frame)?.[1]
    return data === undefined || data === '[DONE]' ? [] : [JSON.parse(data) as UIMessageChunk]
  })
}

const fold = async (chunks: readonly UIMessageChunk[]): Promise<UIMessage[]> => {
  const { messagesOfChunks } = await import('../../vercel/resume-stream')
  return messagesOfChunks(chunks)
}

test('a reload of the last 20 steps of one 5,000-step turn reads only their rows', async () => {
  const { store } = await storeWithLog()
  expect(await store.head?.({ streamId: 's' })).toBe(TOTAL)
  store.resetRowsRead()
  const point = await resumePointOfStore({ store, streamId: 's', last: RECENT, options: OPTIONS })
  expect(point.messages.map((message) => message.id)).toEqual(
    Array.from({ length: RECENT }, (_, index) => `long#${String(STEPS - RECENT + index)}`),
  )
  expect(store.rowsRead()).toBeLessThanOrEqual(RECENT * PER_STEP + PROBES)
  expect(store.rowsRead()).toBeLessThan(TOTAL / 20)
})

test('scroll-back to the start draws every step once and matches the whole stored thread', async () => {
  const { store, rows } = await storeWithLog()
  const whole: UIMessage[] = projectChat({
    rows: rows.map((entry) => entry.event) as unknown as RecordEvent[],
    status: { status: EAgentStatus.Completed, pendingInputs: 0 },
    options: OPTIONS,
  }).messages.filter((message) => message.role === 'assistant')
  expect(whole).toHaveLength(STEPS)
  const tail = await resumePointOfStore({ store, streamId: 's', last: 1, options: OPTIONS })
  const last = tail.messages[0]?.id ?? ''
  let before = last
  let read = 0
  const seen: string[] = [last]
  for (;;) {
    store.resetRowsRead()
    const page = await messagesBefore({
      store,
      streamId: 's',
      before,
      limit: RECENT,
      options: OPTIONS,
    })
    read += store.rowsRead()
    if (page.length === 0) break
    seen.unshift(...page.map((message) => message.id))
    before = page[0]?.id ?? ''
  }
  expect(seen).toEqual(whole.map((message) => message.id))
  expect(new Set(seen).size).toBe(STEPS)
  expect(read).toBeLessThan(TOTAL * 2)
})

test('a reconnect inside the open step reads only that step and matches the whole stream', async () => {
  const { store } = await storeWithLog()
  const point = await resumePointOfStore({ store, streamId: 's', last: 1, options: OPTIONS })
  store.resetRowsRead()
  const resumed = await framesOf({ store, token: point.resumeFrom })
  const reconnectRead = store.rowsRead()
  const whole = await framesOf({ store })
  const all = await fold(whole)
  expect(all).toHaveLength(STEPS)
  expect(await fold(resumed)).toEqual(all.slice(-1))
  expect(point.messages).toEqual(all.slice(-1) as never)
  expect(reconnectRead).toBeLessThanOrEqual(OPEN_ROWS + PROBES)
})
