import { expect, test } from 'bun:test'

import { checkpointKeyOf } from '../durable-start'
import { durableEventSink } from '../durable-sink'
import { sqliteRuntime } from '../../runtime/sqlite'
import { assistant } from '../../vercel/__tests__/resume-fixture'

const deferred = () => {
  let resolve = (): void => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const fetchOk = (async () => Response.json({ stored: true })) as unknown as typeof fetch
const history = async ({ after = 0 } = {}) =>
  after < 1 ? ([assistant(1, 'one').event] as never) : []

test('a checkpoint failure cannot silently turn a successful flush into an uncheckpointed restart', async () => {
  let saved: number | undefined
  let attempts = 0
  const checkpoint = {
    read: async () => saved,
    write: async (value: number) => {
      attempts++
      if (attempts === 1) throw new Error('temporary database outage')
      saved = value
    },
  }
  const sink = durableEventSink({
    url: 'https://x.test/events',
    streamId: 's',
    intervalMs: 0,
    agent: { history },
    fetch: fetchOk,
    checkpoint,
  })
  let error: unknown
  try {
    await sink.flush()
  } catch (caught) {
    error = caught
  }
  await sink.close()
  expect(error !== undefined || saved === 1).toBe(true)
})

test('a close retries the pending checkpoint and rejects when it cannot save it', async () => {
  const failing = durableEventSink({
    url: 'https://x.test/events',
    streamId: 's',
    intervalMs: 0,
    agent: { history },
    fetch: fetchOk,
    closeTimeoutMs: 30,
    retryDelayMs: 1,
    checkpoint: {
      read: async () => undefined,
      write: async () => {
        throw new Error('still down')
      },
    },
  })
  await failing.flush().catch(() => undefined)
  let error: unknown
  try {
    await failing.close()
  } catch (caught) {
    error = caught
  }
  expect(String(error)).toContain('still down')
})

test('close during a held write waits, and two writes remain ordered', async () => {
  const entered = deferred()
  const release = deferred()
  const writes: number[] = []
  const saved: number[] = []
  const sink = durableEventSink({
    url: 'https://x.test/events',
    streamId: 's',
    intervalMs: 0,
    batchSize: 1,
    fetch: fetchOk,
    agent: {
      history: async ({ after = 0 } = {}) =>
        [1, 2]
          .filter((seq) => seq > after)
          .map((seq) => assistant(seq, `row ${seq}`).event) as never,
    },
    checkpoint: {
      read: async () => undefined,
      write: async (value) => {
        writes.push(value)
        if (value === 1) {
          entered.resolve()
          await release.promise
        }
        saved.push(value)
      },
    },
  })
  await entered.promise
  let closed = false
  const closing = sink.close().then(() => {
    closed = true
  })
  await Promise.resolve()
  await Promise.resolve()
  expect(closed).toBe(false)
  expect(writes).toEqual([1])
  release.resolve()
  await closing
  expect(writes).toEqual([1, 2])
  expect(saved).toEqual([1, 2])
})

test('a scheduled poll during a slow checkpoint does not permanently stop future polling', async () => {
  const entered = deferred()
  const release = deferred()
  const scheduled = new Map<number, () => void>()
  let next = 0
  const sink = durableEventSink({
    url: 'https://x.test/events',
    streamId: 's',
    intervalMs: 250,
    agent: { history },
    fetch: fetchOk,
    setTimer: (callback) => {
      const id = ++next
      scheduled.set(id, callback)
      return id
    },
    clearTimer: (id) => {
      scheduled.delete(Number(id))
    },
    checkpoint: {
      read: async () => undefined,
      write: async () => {
        entered.resolve()
        await release.promise
      },
    },
  })
  const flushing = sink.flush()
  await entered.promise
  for (let index = 0; index < 20; index++) await Promise.resolve()
  expect(scheduled.size).toBe(1)
  const pending = [...scheduled.entries()][0] as [number, () => void]
  scheduled.delete(pending[0])
  pending[1]()
  release.resolve()
  await flushing
  const keepsPolling = scheduled.size > 0
  await sink.close()
  expect(keepsPolling).toBe(true)
})

test('URLs with queries remain distinct and sinkId preserves identity over a URL change', async () => {
  const runtime = sqliteRuntime(':memory:')
  let posts = 0
  const agent = { history, runtime }
  for (const options of [
    { url: 'https://x.test/events?token=a' },
    { url: 'https://x.test/events?token=b' },
    { url: 'https://x.test/events?token=c', sinkId: 'receiver' },
    { url: 'https://new.test/events?token=d', sinkId: 'receiver' },
  ]) {
    const sink = durableEventSink({
      ...options,
      agent,
      streamId: 's',
      intervalMs: 0,
      fetch: (async () => {
        posts++
        return Response.json({ stored: true })
      }) as unknown as typeof fetch,
    })
    await sink.flush()
    await sink.close()
  }
  await runtime.close()
  expect(posts).toBe(3)
  expect(checkpointKeyOf({ url: 'https://x.test/events?token=a' })).not.toBe(
    checkpointKeyOf({ url: 'https://x.test/events?token=b' }),
  )
})
