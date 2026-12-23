import { anthropic } from '@ai-sdk/anthropic'
import {
  createAgent,
  sqliteRuntime,
  toUIMessageStream,
  uiMessagesOf,
  type EventPolicy,
} from '@byatlas/agent-sdk'
import {
  batchRowsOf,
  durableEventSink,
  eventBatchHandler,
  eventSource,
  inboxHandler,
  pullInbox,
  storedTail,
  type RemoteBatch,
  type RemoteEvent,
  type RemoteStoredEvent,
} from '@byatlas/agent-sdk/remote'
import { readUIMessageStream } from 'ai'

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

const rowsAfter = (after: number): RemoteStoredEvent[] => stored.filter((row) => row.cursor > after)

const localFetch =
  (handler: (request: Request) => Promise<Response>) =>
  (input: string | URL | Request, init?: RequestInit): Promise<Response> =>
    handler(input instanceof Request ? input : new Request(String(input), init))

const cursors = new Map<string, number>()
const sink = durableEventSink({
  url: 'https://app.example.com/api/agent/events',
  streamId,
  agent,
  checkpoint: {
    read: async () => cursors.get(streamId),
    write: async (cursor) => {
      cursors.set(streamId, cursor)
    },
  },
  redact: agent.redact,
  policy: {
    includeToolInputs: ({ toolName }) => ({ summary: `${toolName} was called` }),
    includeToolResults: ({ toolName }) => ({ summary: `${toolName} returned` }),
    includeErrorText: false,
  } satisfies EventPolicy,
  fetch: localFetch(store),
})

const runTurn = async (text: string): Promise<void> => {
  const pump = (async () => {
    for await (const event of agent.events()) {
      sink.push(event)
      if (event.type === 'turn-end') return
    }
  })()
  await agent.send(text)
  await pump
}

const untilTurnEnd = async function* (args: {
  source: AsyncIterable<RemoteEvent>
  stop: AbortController
}) {
  for await (const event of args.source) {
    yield event
    if (event.type !== 'turn-end') continue
    args.stop.abort()
    return
  }
}

try {
  await runTurn('Plan three days in Rome.')

  const messages = await uiMessagesOf(eventSource({ stored }))
  for (const message of messages)
    for (const part of message.parts) if (part.type === 'text') console.log(part.text)

  const stop = new AbortController()
  const from = cursor
  const live = eventSource({
    stored: rowsAfter(from),
    after: from,
    live: storedTail({
      read: (after) => rowsAfter(after),
      intervalMs: 20,
      signal: stop.signal,
    }),
  })

  const reading = (async () => {
    const source = untilTurnEnd({ source: live, stop })
    const printed = new Map<string, number>()
    for await (const message of readUIMessageStream({ stream: toUIMessageStream(source) })) {
      const text = message.parts
        .flatMap((part) => (part.type === 'text' ? [part.text] : []))
        .join('')
      const done = printed.get(message.id) ?? 0
      process.stdout.write(text.slice(done))
      printed.set(message.id, text.length)
    }
    process.stdout.write('\n')
  })()
  await runTurn('Make the last day a day trip.')
  await reading
  await sink.close()

  const waiting = [{ id: 'message-1', text: 'Book the train for day two.' }]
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

  console.log(
    `\n${String(messages.length)} stored messages, ${String(pulled.enqueued)} pulled, ${String(pulled.pending)} pending`,
  )
} finally {
  await runtime.close()
}
