import {
  createAgent,
  resumableUIMessageStreamResponse,
  resumeFromOf,
  resumePointOf,
} from '@byatlas/agent-sdk'
import {
  ResumableChatTransport,
  batchRowsOf,
  durableEventSink,
  eventBatchHandler,
  eventSource,
  type RemoteBatch,
  type RemoteStoredEvent,
} from '@byatlas/agent-sdk/remote'
import { scriptedModel } from '@byatlas/agent-sdk/testing'
import { readUIMessageStream, type UIMessage, type UIMessageChunk } from 'ai'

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

const options = { includeUserMessages: true, includeToolInputs: true, includeToolResults: true }

const streamRoute = (request: Request): Response =>
  resumableUIMessageStreamResponse(eventSource({ stored: [...stored] }), {
    ...options,
    resumeFrom: resumeFromOf(request),
  })

const cutAfter = async (frames: number, response: Response): Promise<Response> => {
  const kept = (await response.text()).split('\n\n').slice(0, frames)
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(`${kept.join('\n\n')}\n\n`))
      controller.close()
    },
  })
  return new Response(body, { headers: response.headers })
}

let requests = 0
const streamFetch = async (input: string | URL | Request, init?: RequestInit) => {
  requests += 1
  const response = streamRoute(input instanceof Request ? input : new Request(String(input), init))
  return requests === 1 ? cutAfter(28, response) : response
}
const transport = new ResumableChatTransport({
  api: 'https://app.example.com/api/chat',
  fetch: streamFetch,
})

const readMessages = async (stream: ReadableStream<UIMessageChunk>): Promise<UIMessage[]> => {
  const messages: UIMessage[] = []
  for await (const message of readUIMessageStream({ stream, onError: () => undefined })) {
    if (messages.at(-1)?.id === message.id) messages[messages.length - 1] = message
    else messages.push(message)
  }
  return messages
}

const reconnect = async (): Promise<UIMessage[]> => {
  const stream = await transport.reconnectToStream({ chatId: streamId })
  return stream === null ? [] : readMessages(stream)
}

const agent = createAgent({
  model: scriptedModel(['Day one: the Forum.', 'Day three: a train to Orvieto.']),
  threadId: streamId,
  analytics: false,
})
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
  fetch: async (input, init) =>
    store(input instanceof Request ? input : new Request(String(input), init)),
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

await runTurn('Plan three days in Rome.')
await runTurn('Make the last day a day trip.')
await sink.close()

const cut = await reconnect()
console.log(`cut: ${String(cut.length)} messages, resume from ${String(transport.resumeFrom)}`)

const replay = await reconnect()
const rebuilt = [...cut.slice(0, -1), ...replay]

const reload = await resumePointOf(eventSource({ stored }), options)
console.log(
  `reload: ${String(reload.messages.length)} messages, resume from ${String(reload.resumeFrom)}`,
)
console.log(
  `rebuilt equals uninterrupted: ${String(JSON.stringify(rebuilt) === JSON.stringify(reload.messages))}`,
)
