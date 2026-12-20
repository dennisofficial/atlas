import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, sqliteRuntime, uiMessagesOf, type EventPolicy } from '@byatlas/agent-sdk'
import {
  eventBatchHandler,
  eventSource,
  httpEventSink,
  inboxHandler,
  pullInbox,
  type RemoteBatch,
  type RemoteEvent,
} from '@byatlas/agent-sdk/remote'

type RemoteStoredEvent = { cursor: number; event: RemoteEvent }

const runtime = sqliteRuntime(':memory:')
const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  threadId: 'trip',
  runtime,
})
const streamId = 'trip'
const stored: RemoteStoredEvent[] = []
const keys = new Set<string>()
let cursor = 0

const store = eventBatchHandler({
  append: (batch: RemoteBatch) => {
    const key = `${batch.streamId}:${batch.epoch ?? ''}:${String(batch.seq)}`
    if (keys.has(key)) return 'duplicate'
    keys.add(key)
    for (const event of batch.events) stored.push({ cursor: (cursor += 1), event })
    return { stored: true, cursor }
  },
})

const localFetch =
  (handler: (request: Request) => Promise<Response>) =>
  (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
    handler(input instanceof Request ? input : new Request(input, init))

const sink = httpEventSink({
  url: 'https://app.example.com/api/agent/events',
  streamId,
  redact: agent.redact,
  policy: {
    includeToolInputs: ({ toolName }) => ({ summary: `${toolName} was called` }),
    includeToolResults: ({ toolName }) => ({ summary: `${toolName} returned` }),
    includeErrorText: false,
  } satisfies EventPolicy,
  fetch: localFetch(store),
})

const pump = (async () => {
  for await (const event of agent.events()) {
    sink.push(event)
    if (event.type === 'turn-end') return
  }
})()

try {
  await agent.send('Plan three days in Rome.')
  await pump
  await sink.close()

  const messages = await uiMessagesOf(eventSource({ stored }))
  for (const message of messages)
    for (const part of message.parts) if (part.type === 'text') console.log(part.text)

  const waiting = [{ id: 'message-1', text: 'Make the last day a day trip.' }]
  const inbox = inboxHandler({
    pending: () => waiting,
    ack: () => waiting.length,
  })

  const pulled = await pullInbox({
    url: 'https://app.example.com/api/agent/inbox',
    streamId,
    agent,
    fetch: localFetch(inbox),
  })

  console.log(`\n${String(messages.length)} messages, ${String(pulled.enqueued)} pulled`)
} finally {
  await runtime.close()
}
