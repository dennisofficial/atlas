# Guide: run the agent in one process and draw it in another

A worker holds the agent; the page holds `useChat`. The AI SDK cannot see a function call, so the events have to travel. Hand-write a POST loop, a retry, a queue and an SSE endpoint and you have a small transport to keep correct.

The SDK ships the three pieces this needs. The agent side is one sink, the server side is one handler, and the page side is one client. Every piece is a plain `fetch`-style function, so it works in a Next.js route handler, Hono and `Bun.serve`, with no build step and no extra dependency.

## Post the events from the worker

`httpEventSink` batches the agent's events to one URL. It sends at most one batch at a time, so the order is kept. It retries a failed batch with backoff and keeps the batch number, so a repeat is a duplicate the receiver drops. The buffer is bounded; a stream that outruns the network drops counts, never memory.

Each sink instance carries a random **epoch** in every batch. A restarted worker starts again at batch `0`; the receiver keeps the new events instead of treating them as a duplicate of the old run.

```ts
import { createAgent, liveEvents } from '@byatlas/agent-sdk'
import { httpEventSink } from '@byatlas/agent-sdk/remote'

const agent = createAgent({ model, threadId: 'trip' })
const sink = httpEventSink({
  url: 'https://app.example.com/api/agent/events',
  streamId: 'trip',
  token: process.env.AGENT_TOKEN,
  redact: agent.redact,
})

for await (const event of agent.events()) sink.push(event)

await agent.send('Plan three days in Rome.')
await sink.close()
```

`agent.events()` is already redacted when the agent has a redactor. Pass `redact` when you push events from anywhere else; the sink rewrites a record row, a chunk and an event envelope before it queues them.

A `turn-end` event flushes at once. Otherwise the sink flushes when the buffer reaches `flushBytes` or after `intervalMs`. `stats()` reports `batches`, `events`, `failed` and `dropped`.

## Receive them on the server

`createEventHub` holds the events of each stream in memory and wakes every reader. `remoteHandler` is the fetch handler: `POST /events` stores a batch, `GET /events?stream=<id>` re-exposes it as Server-Sent Events, and `POST /enqueue` posts a message into the live run.

```ts
import { createEventHub, remoteHandler } from '@byatlas/agent-sdk/remote'

const hub = createEventHub()
const live = new Map<string, Agent>()

export const handler = remoteHandler({
  hub,
  token: process.env.AGENT_TOKEN,
  agentFor: (streamId) => live.get(streamId),
})
```

Mount it anywhere a fetch handler fits. With Next.js, export it from `app/api/agent/[[...path]]/route.ts`; with `Bun.serve`, pass it as `fetch`.

A `seq` at or below the last stored one under the same epoch is a duplicate, so a retried batch stores nothing; a new epoch accepts its batch `0` again. `GET` accepts `?after=<n>` to skip what the page already has, and sends a comment heartbeat every 15 seconds so a proxy keeps the connection open. The stream sends a heartbeat only while the reader has room, so a stalled client cannot grow the queue.

The hub bounds what it keeps: one stream holds `maxEventsPerStream` events (default 1000) and the hub holds `maxStreams` streams (default 100). Retention never trims past a live reader's cursor, so a slow reader receives every event it has not read yet. A reader that stalls longer than `maxRetainedEvents` (four times `maxEventsPerStream` by default) receives one `{ type: 'stream-error' }` event and its stream ends, rather than the hub holding an unbounded buffer. The least recently used idle stream is dropped; `cursor()` keeps counting from the start, so a reconnect with a stale `after` continues at the oldest event the hub still has. When a reader goes away, the handler aborts the subscription and releases the stream, so a cancelled tab frees it.

`agentFor` returns the agent that owns a stream, or `undefined`. `enqueueHandler` answers `404` when no live run owns the stream, so the caller learns that the run ended instead of waiting.

## Draw it on the page

`remoteEvents` reads the SSE endpoint as an async iterable of agent events. Give it to `toUIMessageStream` and the page draws the run with the same chunks the in-process adapter produces.

```ts
import { liveEvents, toUIMessageStream } from '@byatlas/agent-sdk'
import { remoteEvents } from '@byatlas/agent-sdk/remote'

const events = remoteEvents({
  url: '/api/agent/events',
  streamId: 'trip',
  after: 0,
})

return uiMessageStreamResponse(toUIMessageStream(events))
```

On the browser side, read the same endpoint with `useChat`'s transport, or pass `remoteEvents` to `readUIMessageStream`. A reconnect passes the count it already has as `after`, so the page resumes without a gap and without a repeat.

`enqueueRemote` posts one message into the live run:

```ts
import { enqueueRemote } from '@byatlas/agent-sdk/remote'

await enqueueRemote({
  url: '/api/agent/enqueue',
  streamId: 'trip',
  text: 'Hold the seat for day two.',
  idempotencyKey: 'message-41',
})
```

The idempotency key reaches `agent.enqueue`, so a repeated post keeps one inbox row. The reply reports `{ accepted: true, pending }`.

## Authenticate the caller

There is no auth scheme of our own. Pass `token` and both handlers require `Authorization: Bearer <token>`. Pass `authorize(request)` when you already have a session or a signature to check: it wins over `token`, returns `true` or `false`, and may be async. The clients send `token`, and `headers()` adds anything else your gateway needs.

Authorize the stream id, not only the request. A stream id is not proof of ownership.

## Why not Workflow World streams

Workflow World streams (`workflow` v5) would fit the shape, but they bring the Workflow build step, a deployment target and their own client. This transport is three functions over `fetch`, works in any runtime that has fetch and a `ReadableStream`, and adds no dependency to a consumer who only wants the UI stream. If you already run Workflow, put `remoteHandler` behind a World stream: the events are plain JSON either way.

## Check it yourself

Run the example. It starts a local server, sends one turn through the sink and prints what the page received:

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
cp node_modules/@byatlas/agent-sdk/examples/remote.ts .
bun remote.ts
```

Check four things:
1. The printed event count equals the number of events the agent emitted, in order.
2. Kill the server before the turn and start it again. The sink retries, `stats().failed` stays at zero, and no event appears twice.
3. Post the same enqueue twice with one idempotency key. `pending` does not grow.
4. Point `remoteEvents` at `?after=2` and check that the first two events do not appear.

## See a working example

[Open the complete remote transport](../examples/remote.ts). It runs a real agent, a local server and a page reader in one file.
