import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, sqliteRuntime, uiMessagesOf, type EventPolicy } from '@byatlas/agent-sdk'
import {
  batchRowsOf,
  durableEventSink,
  eventBatchHandler,
  eventSource,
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
const seen = new Set<string>()
let cursor = 0

const store = eventBatchHandler({
  append: (batch: RemoteBatch) => {
    const fresh = batchRowsOf(batch).filter((row) => !seen.has(row.id))
    if (fresh.length === 0) return 'duplicate'
    for (const row of fresh) {
      seen.add(row.id)
      stored.push({ cursor: (cursor += 1), event: row.event })
    }
    return { stored: true, cursor }
  },
})

const localFetch =
  (handler: (request: Request) => Promise<Response>) =>
  (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
    handler(input instanceof Request ? input : new Request(input, init))

const sink = durableEventSink({
  url: 'https://app.example.com/api/agent/events',
  streamId,
  agent,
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
