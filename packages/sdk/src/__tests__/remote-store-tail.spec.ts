import { afterEach, describe, expect, test } from 'bun:test'

import { batchRowsOf, eventBatchHandler, type AppendResult } from '../remote/server'
import { eventSource } from '../remote/source'
import { storedTail } from '../remote/tail'
import type { RemoteBatch, RemoteEvent, RemoteStoredEvent } from '../remote/types'
import { uiMessageStreamResponse } from '../vercel/ui-stream'

type Row = RemoteStoredEvent & { streamId: string }

const rowStore = () => {
  const rows: Row[] = []
  const keys = new Set<string>()
  let cursor = 0
  const append = (batch: RemoteBatch): AppendResult => {
    const fresh = batchRowsOf(batch).filter((row) => !keys.has(`${batch.streamId}:${row.id}`))
    if (fresh.length === 0) return 'duplicate'
    for (const row of fresh) {
      keys.add(`${batch.streamId}:${row.id}`)
      cursor += 1
      rows.push({ streamId: batch.streamId, cursor, event: row.event })
    }
    return { stored: true, cursor }
  }
  const after = (streamId: string, from: number): RemoteStoredEvent[] =>
    rows
      .filter((row) => row.streamId === streamId && row.cursor > from)
      .map((row) => ({ cursor: row.cursor, event: row.event }))
  const count = (): number => rows.length
  return { append, after, count }
}

const said = (args: { text: string; seq: number }): RemoteEvent =>
  ({
    type: 'event',
    id: `evt-${String(args.seq)}`,
    event: {
      type: 'assistant-said',
      parts: [{ type: 'text', text: args.text }],
      id: `evt-${String(args.seq)}`,
      seq: args.seq,
      threadId: 'thread-1',
      runId: 'run-1',
      parentRunId: undefined,
      depth: 0,
      at: '2026-12-19T00:00:00.000Z',
    },
  }) as unknown as RemoteEvent

const turnEnd = (): RemoteEvent =>
  ({ type: 'turn-end', outcome: { status: 'completed' } }) as unknown as RemoteEvent

const batchOf = (args: { seq: number; text: string; at: number }): RemoteBatch => ({
  streamId: 'thread-1',
  epoch: `epoch-${String(args.at)}`,
  seq: args.seq,
  events: [said({ text: args.text, seq: args.at }), turnEnd()],
})

const textsOf = (events: readonly RemoteEvent[]): string[] =>
  events.flatMap((event) => {
    const { event: inner } = event as unknown as { event?: { parts?: Array<{ text?: string }> } }
    const parts = inner?.parts ?? []
    return parts.flatMap((part) => (typeof part.text === 'string' ? [part.text] : []))
  })

const servers: Array<{ url: string; stop: () => void }> = []

afterEach(() => {
  for (const server of servers.splice(0)) server.stop()
})

describe('the store-backed live tail', () => {
  test('keeps reading the store after the server that stored the first turn is gone', async () => {
    const store = rowStore()
    store.append(batchOf({ seq: 0, text: 'the first answer', at: 1 }))
    const controller = new AbortController()
    let reads = 0

    const live = storedTail({
      read: (after) => {
        reads += 1
        if (reads === 2) store.append(batchOf({ seq: 0, text: 'the second answer', at: 2 }))
        return store.after('thread-1', after)
      },
      signal: controller.signal,
      wait: async () => {
        if (reads >= 3) controller.abort()
      },
    })

    const seen: RemoteEvent[] = []
    for await (const event of eventSource({
      stored: store.after('thread-1', 2),
      after: 2,
      live,
    }))
      seen.push(event)

    expect(textsOf(seen)).toEqual(['the second answer'])
    expect(seen.map((event) => event.type)).toEqual(['event', 'turn-end'])
  })

  test('drops a row the replay already drew and ends on abort', async () => {
    const store = rowStore()
    store.append(batchOf({ seq: 0, text: 'the first answer', at: 1 }))
    store.append(batchOf({ seq: 0, text: 'the second answer', at: 2 }))
    const controller = new AbortController()

    const live = storedTail({
      read: (after) => store.after('thread-1', after),
      signal: controller.signal,
      wait: async () => controller.abort(),
    })
    const seen: RemoteEvent[] = []
    for await (const event of eventSource({ stored: store.after('thread-1', 0), live }))
      seen.push(event)

    expect(textsOf(seen)).toEqual(['the first answer', 'the second answer'])
    expect(store.count()).toBe(4)
  })

  test('reads only its own stream from a cursor the whole store shares', async () => {
    const store = rowStore()
    store.append(batchOf({ seq: 0, text: 'mine', at: 1 }))
    store.append({ streamId: 'thread-2', epoch: 'other', seq: 0, events: [turnEnd()] })
    store.append(batchOf({ seq: 1, text: 'mine again', at: 2 }))

    expect(store.after('thread-1', 0).map((row) => row.cursor)).toEqual([1, 2, 4, 5])
    expect(store.after('thread-2', 0).map((row) => row.cursor)).toEqual([3])
  })
})

describe('the store-backed page endpoint across a server restart', () => {
  const serveStore = (args: { store: ReturnType<typeof rowStore> }) => {
    const append = eventBatchHandler({ append: (batch) => args.store.append(batch) })
    const handler = (request: Request): Promise<Response> | Response => {
      const url = new URL(request.url)
      if (request.method === 'POST') return append(request)
      if (url.pathname !== '/page') return new Response(null, { status: 404 })
      const from = Number(url.searchParams.get('after') ?? '0')
      return uiMessageStreamResponse(
        eventSource({
          stored: args.store.after('thread-1', from),
          after: from,
          live: storedTail({
            read: (after) => args.store.after('thread-1', after),
            intervalMs: 5,
            signal: request.signal,
          }),
        }),
        { includeToolInputs: true },
      )
    }
    const server = Bun.serve({ port: 0, fetch: handler })
    const entry = { url: server.url.toString().replace(/\/$/, ''), stop: () => server.stop(true) }
    servers.push(entry)
    return entry
  }

  const post = (url: string, batch: RemoteBatch): Promise<Response> =>
    fetch(`${url}/events`, { method: 'POST', body: JSON.stringify(batch) })

  const bodyReader = async (args: { url: string }) => {
    const controller = new AbortController()
    const response = await fetch(args.url, { signal: controller.signal })
    const reader = response.body?.getReader()
    if (reader === undefined) throw new Error('no body')
    const decoder = new TextDecoder()
    let body = ''
    const until = async (text: string): Promise<string> => {
      for (;;) {
        if (body.includes(text)) return body
        const next = await reader.read()
        if (next.done === true) return body
        body += decoder.decode(next.value, { stream: true })
      }
    }
    return { until, close: () => controller.abort() }
  }

  test('a reader keeps up with a turn stored after the page server restarted', async () => {
    const store = rowStore()
    const first = serveStore({ store })
    expect((await post(first.url, batchOf({ seq: 0, text: 'the first answer', at: 1 }))).ok).toBe(
      true,
    )
    first.stop()

    const second = serveStore({ store })
    const reader = await bodyReader({ url: `${second.url}/page?stream=thread-1&after=0` })
    await reader.until('the first answer')
    expect((await post(second.url, batchOf({ seq: 0, text: 'the second answer', at: 2 }))).ok).toBe(
      true,
    )
    const body = await reader.until('the second answer')
    reader.close()

    expect(body.match(/the first answer/g) ?? []).toHaveLength(1)
    expect(body.match(/the second answer/g) ?? []).toHaveLength(1)
  })
})
