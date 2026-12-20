import { describe, expect, test } from 'bun:test'
import { readUIMessageStream } from 'ai'

import { durableEventSink } from '../remote/durable-sink'
import type { DurableLogRow, RemoteEvent } from '../remote/types'
import { toUIMessageStream } from '../vercel/ui-stream'

const said: DurableLogRow & { parts: unknown[]; runId: string } = {
  type: 'assistant-said',
  parts: [{ type: 'text', text: 'Rome, in one day.' }],
  id: 'evt-2',
  seq: 2,
  runId: 'run-1',
}

const delta = {
  type: 'chunk',
  key: { runId: 'run-1', step: 0, attempt: 0 },
  chunk: { type: 'text-delta', id: 'live-1', text: 'Rome, in one day.' },
} as unknown as RemoteEvent

const textEnd = {
  type: 'chunk',
  key: { runId: 'run-1', step: 0, attempt: 0 },
  chunk: { type: 'text-end', id: 'live-1' },
} as unknown as RemoteEvent

const turnEnd = {
  type: 'turn-end',
  outcome: { status: 'completed', runId: 'run-1' },
} as unknown as RemoteEvent

const envelopeOf = (row: DurableLogRow): RemoteEvent =>
  ({ type: 'event', event: row }) as unknown as RemoteEvent

const textsOf = async (events: readonly RemoteEvent[]): Promise<string[]> => {
  const latest = new Map<string, string[]>()
  const order: string[] = []
  const source = (async function* () {
    yield* events
  })()
  for await (const message of readUIMessageStream({ stream: toUIMessageStream(source) })) {
    if (!latest.has(message.id)) order.push(message.id)
    latest.set(
      message.id,
      message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])),
    )
  }
  return order.flatMap((id) => latest.get(id) ?? []).filter((text) => text !== '')
}

describe('the durable sink when the log becomes readable before the turn ends', () => {
  test('posts the row before the turn-end that closes it, so the text is drawn once', async () => {
    const posted: RemoteEvent[] = []
    let rows: DurableLogRow[] = []
    const sink = durableEventSink({
      url: 'http://app.test/events',
      streamId: 'trip',
      agent: { history: async () => rows },
      intervalMs: 0,
      fetch: async (_input, init) => {
        const batch = JSON.parse(String(init?.body)) as { events: RemoteEvent[] }
        posted.push(...batch.events)
        return new Response('{}')
      },
    })

    sink.push(delta)
    sink.push(textEnd)
    rows = [said]
    sink.push(envelopeOf(said))
    sink.push(turnEnd)
    await sink.close()

    expect(posted.map((event) => event.type)).toEqual([
      'chunk',
      'chunk',
      'assistant-said',
      'turn-end',
    ])
    expect(await textsOf(posted)).toEqual(['Rome, in one day.'])
  })
})
