import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, toUIMessageStream } from '@byatlas/agent-sdk'
import {
  createEventHub,
  enqueueRemote,
  httpEventSink,
  remoteEvents,
  remoteHandler,
} from '@byatlas/agent-sdk/remote'
import { readUIMessageStream } from 'ai'

const agent = createAgent({ model: anthropic('claude-opus-4-5'), threadId: 'trip' })

const hub = createEventHub()
const handler = remoteHandler({
  hub,
  agentFor: (streamId) => (streamId === 'trip' ? agent : undefined),
})

const localFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
  handler(input instanceof Request ? input : new Request(input, init))

const sink = httpEventSink({
  url: 'https://app.example.com/api/agent/events',
  streamId: 'trip',
  redact: agent.redact,
  fetch: localFetch,
})

const pump = (async () => {
  for await (const event of agent.events()) {
    sink.push(event)
    if (event.type === 'turn-end') return
  }
})()

const events = remoteEvents({
  url: 'https://app.example.com/api/agent/events',
  streamId: 'trip',
  fetch: localFetch,
})

const reading = (async () => {
  for await (const message of readUIMessageStream({ stream: toUIMessageStream(events) })) {
    for (const part of message.parts) if (part.type === 'text') process.stdout.write(part.text)
  }
})()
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
