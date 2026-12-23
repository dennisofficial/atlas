import { expect, test } from 'bun:test'

import { durableEventSink } from '../durable-sink'
import { sqliteRuntime } from '../../runtime/sqlite'
import { assistant } from '../../vercel/__tests__/resume-fixture'

const agentOf = (
  rows: () => readonly { cursor: number; event: unknown }[],
  runtime: ReturnType<typeof sqliteRuntime>,
) => ({
  threadId: 'thread-1',
  runtime,
  history: async ({ after = 0 } = {}) =>
    rows()
      .filter((row) => row.cursor > after)
      .map((row) => row.event) as never,
})

const recorder = () => {
  const ids: string[] = []
  const send = (async (_input: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { events: readonly { id: string }[] }
    ids.push(...body.events.map((event) => event.id))
    return Response.json({ stored: true })
  }) as unknown as typeof fetch
  return { ids, fetch: send }
}

test('one thread posting to a new stream with the same sinkId sends only the new rows', async () => {
  const runtime = sqliteRuntime(':memory:')
  const first: readonly { cursor: number; event: unknown }[] = [assistant(1, 'one')]
  const agent = agentOf(() => current, runtime)
  let current: readonly { cursor: number; event: unknown }[] = first
  const roundOne = recorder()
  const sinkA = durableEventSink({
    url: 'https://a.test/events',
    streamId: 'stream-a',
    sinkId: 'receiver',
    intervalMs: 0,
    agent,
    fetch: roundOne.fetch,
  })
  await sinkA.flush()
  await sinkA.close()

  current = [...first, assistant(2, 'two')]
  const roundTwo = recorder()
  const sinkB = durableEventSink({
    url: 'https://b.test/events',
    streamId: 'stream-b',
    sinkId: 'receiver',
    intervalMs: 0,
    agent,
    fetch: roundTwo.fetch,
  })
  await sinkB.flush()
  await sinkB.close()
  await runtime.close()

  expect(roundOne.ids).toEqual(['e1'])
  expect(roundTwo.ids).toEqual(['e2'])
})

test('two receivers with different URLs and no sinkId do not share a cursor', async () => {
  const runtime = sqliteRuntime(':memory:')
  const rows = [assistant(1, 'one')]
  const agent = agentOf(() => rows, runtime)

  const first = recorder()
  const sinkA = durableEventSink({
    url: 'https://a.test/events',
    streamId: 'stream-a',
    intervalMs: 0,
    agent,
    fetch: first.fetch,
  })
  await sinkA.flush()
  await sinkA.close()

  const second = recorder()
  const sinkB = durableEventSink({
    url: 'https://b.test/events',
    streamId: 'stream-b',
    intervalMs: 0,
    agent,
    fetch: second.fetch,
  })
  await sinkB.flush()
  await sinkB.close()
  await runtime.close()

  expect(first.ids).toEqual(['e1'])
  expect(second.ids).toEqual(['e1'])
})

test('a restart on the same stream sends nothing it already sent', async () => {
  const runtime = sqliteRuntime(':memory:')
  const rows = [assistant(1, 'one'), assistant(2, 'two')]
  const agent = agentOf(() => rows, runtime)
  const first = recorder()
  const sinkA = durableEventSink({
    url: 'https://a.test/events',
    streamId: 'stream-a',
    intervalMs: 0,
    agent,
    fetch: first.fetch,
  })
  await sinkA.flush()
  await sinkA.close()

  const second = recorder()
  const restarted = durableEventSink({
    url: 'https://a.test/events',
    streamId: 'stream-a',
    intervalMs: 0,
    agent,
    fetch: second.fetch,
  })
  await restarted.flush()
  await restarted.close()
  await runtime.close()

  expect(first.ids).toEqual(['e1', 'e2'])
  expect(second.ids).toEqual([])
})
