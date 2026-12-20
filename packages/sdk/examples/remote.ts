import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, sqliteRuntime, toUIMessageStream } from '@byatlas/agent-sdk'
import {
  createEventHub,
  durableEventSink,
  enqueueRemote,
  remoteEvents,
  remoteHandler,
  type RemoteEvent,
} from '@byatlas/agent-sdk/remote'
import { readUIMessageStream } from 'ai'

const runtime = sqliteRuntime(':memory:')
const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  threadId: 'trip',
  runtime,
})

const hub = createEventHub()
const handler = remoteHandler({
  hub,
  basePath: '/api/agent',
  agentFor: (streamId) => (streamId === 'trip' ? agent : undefined),
})

const localFetch = (input: string | URL | Request, init?: RequestInit): Promise<Response> =>
  handler(input instanceof Request ? input : new Request(String(input), init))

const sink = durableEventSink({
  url: 'https://app.example.com/api/agent/events',
  streamId: 'trip',
  agent,
  redact: agent.redact,
  fetch: localFetch,
})

const pump = (async () => {
  for await (const event of agent.events()) {
    sink.push(event)
    if (event.type === 'turn-end') return
  }
})()

const stop = new AbortController()
const events = remoteEvents({
  url: 'https://app.example.com/api/agent/events',
  streamId: 'trip',
  fetch: localFetch,
  signal: stop.signal,
})

const untilTurnEnd = async function* (source: AsyncIterable<RemoteEvent>) {
  for await (const event of source) {
    yield event
    if (event.type !== 'turn-end') continue
    stop.abort()
    return
  }
}

const printed = new Map<string, number>()
const reading = (async () => {
  const stream = toUIMessageStream(untilTurnEnd(events))
  for await (const message of readUIMessageStream({ stream })) {
    const text = message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('')
    const done = printed.get(message.id) ?? 0
    process.stdout.write(text.slice(done))
    printed.set(message.id, text.length)
  }
})()

try {
  await agent.send('Plan three days in Rome.')
  await pump
  await reading
  await sink.close()

  const queued = await enqueueRemote({
    url: 'https://app.example.com/api/agent/enqueue',
    streamId: 'trip',
    text: 'Make the last day a day trip.',
    idempotencyKey: 'message-1',
    fetch: localFetch,
  })
  console.log(`\n${String(queued.pending)} queued, ${String(sink.stats().batches)} batches sent`)
} finally {
  await runtime.close()
}
