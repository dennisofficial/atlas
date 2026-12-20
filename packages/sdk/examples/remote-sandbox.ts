import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, uiMessagesOf } from '@byatlas/agent-sdk'
import {
  eventBatchHandler,
  eventSource,
  httpEventSink,
  inboxHandler,
  pullInbox,
} from '@byatlas/agent-sdk/remote'

const agent = createAgent({ model: anthropic('claude-opus-4-5'), threadId: 'trip' })
const streamId = 'trip'
const stored: Array<{ type: string }> = []
const keys = new Set<string>()

const store = eventBatchHandler({
  append: (batch) => {
    const key = `${batch.streamId}:${batch.epoch ?? ''}:${String(batch.seq)}`
    if (keys.has(key)) return 'duplicate'
    keys.add(key)
    stored.push(...batch.events)
    return 'stored'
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
  fetch: localFetch(store),
})

const pump = (async () => {
  for await (const event of agent.events()) {
    sink.push(event)
    if (event.type === 'turn-end') return
  }
})()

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
