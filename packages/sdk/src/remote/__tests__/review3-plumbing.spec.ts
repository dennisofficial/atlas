import { expect, test } from 'bun:test'

import { durableEventSink } from '../../remote/durable-sink'
import { eventBatchHandler } from '../../remote/server'
import { memoryEventStore } from '../../streams/memory'
import { sqliteRuntime } from '../../runtime/sqlite'
import { assistant } from '../../vercel/__tests__/resume-fixture'

const deferred = () => {
  const box: { resolve: () => void } = { resolve: () => {} }
  const promise = new Promise<void>((resolve) => {
    box.resolve = resolve
  })
  return { promise, resolve: box.resolve }
}

const asFetch = (handler: (request: Request) => Promise<Response>): typeof fetch =>
  (async (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
    handler(input instanceof Request ? input : new Request(String(input), init))) as typeof fetch

const settledAfter = async (promise: Promise<void>): Promise<boolean> => {
  let done = false
  void promise.then(() => {
    done = true
  })
  await Promise.resolve()
  await Promise.resolve()
  return done
}

test('two destination sinks on one thread each receive its durable history', async () => {
  const runtime = sqliteRuntime(':memory:')
  const rows = [assistant(1, 'hello').event]
  const agent = {
    runtime,
    history: async ({ after = 0 } = {}) => rows.filter((row) => Number(row.seq) > after) as never,
  }
  const storeA = memoryEventStore()
  const storeB = memoryEventStore()
  const handlerA = eventBatchHandler({ store: storeA })
  const handlerB = eventBatchHandler({ store: storeB })
  const first = durableEventSink({
    agent,
    streamId: 't1',
    url: 'https://a.test/events',
    intervalMs: 0,
    fetch: asFetch((request) => handlerA(request)),
  })
  await first.flush()
  await first.close()
  const second = durableEventSink({
    agent,
    streamId: 't1',
    url: 'https://b.test/events',
    intervalMs: 0,
    fetch: asFetch((request) => handlerB(request)),
  })
  await second.flush()
  await second.close()
  const received = await storeB.read({ streamId: 't1', after: 0 })
  await runtime.close()
  expect(received.rows.map((row) => row.event.id)).toEqual(['e1'])
})

test('flush waits for the checkpoint write of the batch it acknowledged', async () => {
  const gate = deferred()
  let saved: number | undefined
  const sink = durableEventSink({
    streamId: 't1',
    url: 'https://a.test/events',
    intervalMs: 0,
    agent: {
      history: async ({ after = 0 } = {}) =>
        after === 0 ? ([assistant(1, 'hello').event] as never) : [],
      runtime: {
        checkpoint: {
          read: async () => (saved === undefined ? undefined : String(saved)),
          write: async (_threadId, _key, value) => {
            await gate.promise
            saved = Number(value)
          },
        },
      },
    },
    fetch: (async () => Response.json({ stored: true })) as unknown as typeof fetch,
  })
  const flushing = sink.flush()
  expect(await settledAfter(flushing)).toBe(false)
  gate.resolve()
  await flushing
  expect(saved).toBe(1)
  await sink.close()
})

test('close waits for the checkpoint write of the batch it acknowledged', async () => {
  const gate = deferred()
  let saved: number | undefined
  const sink = durableEventSink({
    streamId: 't1',
    url: 'https://a.test/events',
    intervalMs: 0,
    agent: {
      history: async ({ after = 0 } = {}) =>
        after === 0 ? ([assistant(1, 'hello').event] as never) : [],
      runtime: {
        checkpoint: {
          read: async () => (saved === undefined ? undefined : String(saved)),
          write: async (_threadId, _key, value) => {
            await gate.promise
            saved = Number(value)
          },
        },
      },
    },
    fetch: (async () => Response.json({ stored: true })) as unknown as typeof fetch,
  })
  const closing = sink.close()
  expect(await settledAfter(closing)).toBe(false)
  gate.resolve()
  await closing
  expect(saved).toBe(1)
})
