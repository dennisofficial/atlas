# Guide: run the agent in one process and draw it in another

A worker holds the agent; the page holds `useChat`. The AI SDK cannot see a function call, so the events have to travel. Hand-write a POST loop, a retry, a queue and an SSE endpoint and you have a small transport to keep correct.

The SDK ships the three pieces this needs. The agent side is one sink, the server side is one handler, and the page side is one client. Every piece is a plain `fetch`-style function, so it works in a Next.js route handler, Hono and `Bun.serve`, with no build step and no extra dependency.

## Post the events from the worker

`httpEventSink` batches the agent's events to one URL. It sends at most one batch at a time, so the order is kept. It retries a failed batch with backoff and keeps the batch number, so a repeat is a duplicate the receiver drops. The buffer is bounded; a stream that outruns the network drops counts, never memory.

Its queue is memory, so a crash or a long outage loses what it held. When the agent has a durable runtime, use [`durableEventSink`](#post-the-durable-log-from-the-vm) instead: it sends the agent's log and resends it until the server has every row.

Each sink instance carries a random **epoch** in every batch. A restarted worker starts again at batch `0`; the receiver keeps the new events instead of treating them as a duplicate of the old run.

A batch holds `events`, and each entry is one of four shapes on the wire. A live agent event keeps its own envelope:

| Shape                                                | What it carries                                                                     |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `{ type: 'event', event }`                           | one agent row, such as `tool-called` or `assistant-said`, one level down in `event` |
| `{ type: 'chunk', key, chunk }`                      | one streamed chunk and the `{ runId, step, attempt }` step it belongs to            |
| `{ type: 'step-start' \| 'step-end', key, reason? }` | a step boundary, so a page can order the next step's chunks                         |
| `{ type: 'turn-end', outcome }`                      | how the turn ended, last in the run                                                 |

`httpEventSink` sends the live shapes, because it forwards `agent.events()`. `durableEventSink` sends each row from `agent.history()` flat, with `id`, `seq` and `type` at the top level, because the log already holds the final shape. A batch may hold both if you push rows and chunks yourself. `stream-error` is a fifth, sender-made marker: it stands in for an event the sink dropped or could not fit.

Read a batch with `storedRowsOf(batch)`: it unwraps the `event` envelope and drops the live chunks, the step markers, the turn end and a stream error, so the result is the rows a page draws. A row's payload is then at the top level, `row.output` rather than `row.event.output`.

```ts
import { createAgent } from '@byatlas/agent-sdk'
import { httpEventSink } from '@byatlas/agent-sdk/remote'

const agent = createAgent({ model, threadId: 'trip' })
const sink = httpEventSink({
  url: 'https://app.example.com/api/agent/events',
  streamId: 'trip',
  token: process.env.AGENT_TOKEN,
  redact: agent.redact,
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
```

Subscribe before `send` and leave on `turn-end`. The iterator is unbounded: awaiting it before `send` would wait for events that never come.

`agent.events()` is already redacted when the agent has a redactor. Pass `redact` when you push events from anywhere else; the sink rewrites a record row, a chunk and an event envelope before it queues them.

A `turn-end` event flushes at once. Otherwise the sink flushes when the buffer reaches `flushBytes` or after `intervalMs`. `stats()` reports `batches`, `events`, `failed` and `dropped`.

## Receive them on the server

`createEventHub` holds the events of each stream in memory and wakes every reader. `remoteHandler` is the fetch handler: `POST /events` stores a batch, `GET /events?stream=<id>` re-exposes it as Server-Sent Events, and `POST /enqueue` posts a message into the live run.

```ts
import { createEventHub, remoteHandler } from '@byatlas/agent-sdk/remote'
import type { Agent } from '@byatlas/agent-sdk'

const hub = createEventHub()
const live = new Map<string, Agent>()

export const handler = remoteHandler({
  hub,
  basePath: '/api/agent',
  token: process.env.AGENT_TOKEN,
  agentFor: (streamId) => live.get(streamId),
})
```

Mount it anywhere a fetch handler fits. `basePath` defaults to `''`, which serves only `/events` and `/enqueue`; pass the prefix the app mounts it under, as above for `app/api/agent/[[...path]]/route.ts`. With `Bun.serve`, pass it as `fetch`.

The hub is a meeting point **in one process**. After a server restart, and on every request of a serverless deployment, it starts empty, so its `?after=<n>` counts from zero and does not match a cursor your store kept. Use the hub for a run whose worker and reader share a live process, and a [store-backed tail](#follow-the-store-instead-of-the-hub) when the server may restart.

A `seq` at or below the last stored one under the same epoch is a duplicate, so a retried batch stores nothing; a new epoch accepts its batch `0` again. A row whose id the stream already holds, or whose log `seq` is not above the highest it has stored, is dropped too, so a sink that resends its durable log does not draw it twice even when an old id has left the remembered window; the id is read through an older `{ type: 'event', event: row }` envelope as well, and an oversized row's marker carries that row's log `seq` so it dedups the same way. The hub remembers row ids for a bounded window independent of the retained payload, and it dedups within one batch, so a row trimmed from the payload and sent again is still a duplicate. Rows dedup by sequence only when they arrive in order: a whole-log resend is safe, an old row appended after a newer one is dropped. `GET` accepts `?after=<n>` to skip what the page already has, and sends a comment heartbeat every 15 seconds so a proxy keeps the connection open. The stream sends a heartbeat only while the reader has room, so a stalled client cannot grow the queue.

The hub bounds what it keeps: one stream holds `maxEventsPerStream` events (default 1000) and the hub holds `maxStreams` streams (default 100). Retention never trims past a live reader's cursor, so a slow reader receives every event it has not read yet. A reader that stalls longer than `maxRetainedEvents` (four times `maxEventsPerStream` by default) receives one `{ type: 'stream-error' }` event and its stream ends, rather than the hub holding an unbounded buffer. The least recently used idle stream is dropped; `cursor()` keeps counting from the start, so a reconnect with a stale `after` continues at the oldest event the hub still has. When a reader goes away, the handler aborts the subscription and releases the stream, so a cancelled tab frees it.

`agentFor` returns the agent that owns a stream, or `undefined`. It must also answer `status()` with `pendingInputs`, because the enqueue reply reports how many messages wait. `enqueueHandler` answers `404` when no live run owns the stream, so the caller learns that the run ended instead of waiting.

## Draw it on the page

`remoteEvents` reads the SSE endpoint as an async iterable of agent events. Give it to `toUIMessageStream` and the page draws the run with the same chunks the in-process adapter produces.

```ts
import { uiMessageStreamResponse } from '@byatlas/agent-sdk'
import { remoteEvents } from '@byatlas/agent-sdk/remote'

const events = remoteEvents({
  url: '/api/agent/events',
  streamId: 'trip',
  after: 0,
})

export const GET = async (): Promise<Response> => uiMessageStreamResponse(events)
```

On the browser side, read the same endpoint with `useChat`'s transport, or pass `remoteEvents` to `readUIMessageStream`. A reconnect passes the count it already has as `after`, so the page resumes without a gap and without a repeat.

`remoteEvents` follows the stream until it ends. A `turn-end` does not end it, so a reader that wants one reply ends it itself: abort the signal on `turn-end`, as the [remote example](../examples/remote.ts) does.

`enqueueRemote` posts one message into the live run:

```ts
import { RemoteStreamEndedError, enqueueRemote } from '@byatlas/agent-sdk/remote'

export const post = async (text: string) => {
  try {
    return await enqueueRemote({
      url: '/api/agent/enqueue',
      streamId: 'trip',
      text,
      idempotencyKey: 'message-41',
    })
  } catch (error) {
    if (error instanceof RemoteStreamEndedError) return { accepted: false, pending: 0 }
    throw error
  }
}
```

The idempotency key reaches `agent.enqueue`, so a repeated post keeps one inbox row. The agent behind `agentFor` needs a durable runtime for the key to survive a restart, and its `status()` gives the reply's `pending`. The reply reports `{ accepted: true, pending }`, where `pending` is how many messages wait in the inbox now.

A 404 means no live run owns the stream. `RemoteStreamEndedError` carries that meaning and its `status` is `404`; a 404 also comes from a wrong URL, so branch on it only when the URL is right. Any other unusable answer throws `RemoteHttpError` with its `status` and `url`.

## Loop in a sandbox

Sometimes the agent loop runs in a VM that can sleep, and the web app is serverless. The page cannot reach the VM, the VM may restart, and a turn can take minutes. Keep the events on the server: the VM posts redacted events after an event policy, the server stores them, and every reader projects them when it reads. One projection path means one include/redact policy, and you can change it later without rewriting stored rows.

Build the agent in the VM with a durable runtime. `pullInbox` enqueues each message with its id as the idempotency key, and only a durable runtime keeps that key:

```ts
import { createAgent, sqliteRuntime } from '@byatlas/agent-sdk'

const runtime = sqliteRuntime('/data/agent.sqlite')
const agent = createAgent({ model, threadId: streamId, runtime })
```

### Store the events on the server

`eventBatchHandler` is the receive side. It accepts the same batches the sinks send, with the same size limit, and calls your `append`. Key each row on the `(streamId, row id)` pair from `batchRowsOf`, so a resent row answers `duplicate` instead of storing twice. A batch holds many events under one batch number, so the row id is what makes the key unique; a key on `(streamId, epoch, seq)` alone would keep one row of a whole batch. Return `stored` for a new batch, `duplicate` for a verified duplicate, and `declined` (or `{ stored: false }`) when you did not store a batch that is not a duplicate; the handler answers `{ stored: true }`, `{ stored: false, duplicate: true }` or `{ stored: false, duplicate: false }` and `400`, `401` or `405` the way the other handlers do. A sink advances its cursor only on `stored` and `duplicate`, so a declined batch is retried until your store takes it.

Give every row a **cursor**: a number that only grows in the order the server ingested the events. A global autoincrement id works, because the reader and the writer read the same store; a per-stream counter in the same transaction as the insert works too. Order reads by the cursor. The epoch is a random id from one producer run, so its lexical order says nothing about chronology. A reader that follows the in-memory hub instead needs a per-stream counter, because the hub counts each stream from zero; the store tail below does not care which one you choose.

`storedRowsOf(batch)` gives the rows themselves; the rest of this section keys them for storage.

```ts
import { batchRowsOf, eventBatchHandler } from '@byatlas/agent-sdk/remote'

export const POST = eventBatchHandler({
  token: process.env.AGENT_TOKEN,
  append: async (batch) => {
    const rows = batchRowsOf(batch)
    const { count } = await db.agentEvent.createMany({
      data: rows.map((row) => ({ streamId: batch.streamId, id: row.id, event: row.event })),
      skipDuplicates: true,
    })
    if (count === 0) return 'duplicate'
    const last = await db.agentEvent.findFirst({
      where: { streamId: batch.streamId },
      orderBy: { cursor: 'desc' },
    })
    return { stored: true, cursor: last?.cursor }
  },
})
```

Give the table a unique index on `(streamId, id)` and an autoincrement `cursor`. `batchRowsOf` takes the id the payload carries, and a batch position when it carries none, so the unique index covers both shapes. Mount the handler at `app/api/agent/events/route.ts`.

### Decide what leaves the VM

The server stores what the VM sends. A healthcare or command-running agent must not send raw commands, tool inputs, tool outputs, user text, reasoning or error text at all: the store and every reader would hold them. Pass an `EventPolicy` to the sink. The policy runs first, then the redactor, then the batch leaves the process.

Under a policy every event and every stored row is **rebuilt**, not filtered. Each kind of event has one explicit list of fields that cannot carry tool data or user text, and only those fields are copied. Every nested shape has its own typed projection too, so a field an upstream release adds to a usage record, a failed check or an observation stays behind as well.

What leaves in every mode:
- identity and order: the row id, `seq`, thread id, run id, depth, time, epoch and the hash chain
- tool facts: the tool name, the call id, the ordinal, the token usage, and how the result ended
- lifecycle facts: status, exit code, counts, durations, timings, ports, pids, disk and memory sizes, stage and outcome enums, and the notice stamp
- a PR event's repository and URL, and a workflow run's URL
- names: service and worktree names, model refs and labels, subscription labels and event names, and the ids a sender or permission grant carries (session ids, grant ids, account and provider ids)

What never leaves unless a flag says so:

| Payload                                                                                                                                                                                                                                                                                   | Kept only by                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| tool input, an input delta, an edited approval input, a parked request                                                                                                                                                                                                                    | `includeToolInputs`                                                                               |
| tool output, model text, the envelope body, the model parts, a tool error                                                                                                                                                                                                                 | `includeToolResults`                                                                              |
| reasoning parts and deltas                                                                                                                                                                                                                                                                | `includeReasoning` alone; the assistant-text flag does not remove them when this is `true`        |
| a `user-said` row and its attachments                                                                                                                                                                                                                                                     | `includeUserMessages`                                                                             |
| error and failure text: a run or turn failure, an error chunk, a `stream-error`, and a workspace, wake, session-start or refused-input reason or report; a failed check's summary, title and annotation text; a setup warning and a repo's failure reason                                 | `includeErrorText` (a withheld message becomes `WITHHELD_ERROR_TEXT`, a withheld list is removed) |
| assistant text and text deltas, a sub-agent's `intent` and `prose`, an approval or denial reason, a paused turn's reason, an operator-input `description`                                                                                                                                 | `includeAssistantText` (a withheld text part keeps its id and state with empty text)              |
| file paths, cwd, roots, log and output paths, branch names and a branch's head or base, remote names, worktree descriptors, a context slot's key (only skill, MCP and pinned system slots keep it), a resource fingerprint that embeds its directory, and service and operator-input URLs | `includePaths`                                                                                    |

A kind the SDK does not know is reduced to its `type` and its stamp, including a kind whose name matches an inherited property such as `constructor`.

```ts
import { durableEventSink } from '@byatlas/agent-sdk/remote'
import type { EventPolicy } from '@byatlas/agent-sdk'

const policy: EventPolicy = {
  includeToolInputs: ({ toolName }) => ({ summary: `${toolName} was called` }),
  includeToolResults: ({ toolName }) => ({ summary: `${toolName} returned` }),
  includeErrorText: false,
  includeAssistantText: false,
  includePaths: false,
}

const sink = durableEventSink({
  url: 'https://app.example.com/api/agent/events',
  streamId,
  agent,
  redact: agent.redact,
  policy,
})
```

An unset field takes the reader default: no tool input, no tool result, no reasoning, no user message. `includeErrorText`, `includeAssistantText` and `includePaths` default to `true`, which is today's behaviour without the two new modes. A function returns the safe value to show, or `undefined` to withhold it. `includeToolInputs: true` is the only setting that lets raw tool-input deltas leave the VM. The function form of `includeUserMessages` returns the part that stands in for the message, and that part is what leaves. `includeReasoning: true` keeps reasoning parts and deltas even when `includeAssistantText` is `false`; the two flags are independent and live and stored projections agree.

With every flag `false` the policy is a names, ids, counts, status, timings and PR-links boundary. It is the mode a healthcare repo should run: a tool input, an output, a quoted log line, an assistant paragraph, a filename and a branch name all stay in the VM. A `redact` function still removes secrets from the names and labels that remain: it rewrites a tool name on a stored `tool-called` row, a `tool-dispatched`, `tool-result`, `tool-denied` or `tool-parked` row, and the name of a live `tool-call` or `tool-input-start` chunk, as well as the inputs, outputs, reasons and text it already covered. The row id and the call id do not change, so dedup still keys the same row.

A transformed event carries an `EventPolicyMark`: `policy: { input: 'summary' }` on a tool call, `policy: { result: 'withheld' }` on a tool result, `policy: { userMessage: 'summary', part }` on a user message, or `policy: { text: 'withheld' }` on an assistant or prose event whose text was removed. Each marked value is an `EventPolicyField`: `summary` when the event still carries a safe replacement, `withheld` when the field was removed. `eventPolicyMarkOf` reads the mark. Withholding a denial's reason leaves the denied event itself in place, so a stored replay still renders the call as denied rather than pending. Write the same policy over `agent.history()` with `applyEventPolicyToRows` when you post a stored replay yourself, or over an array of recorded events with `applyEventPolicyToEvents`. `applyEventPolicy` is the live egress form. A stored row pushed straight into a sink is filtered like any live event.

The loop keeps its own stored tool input. The policy applies at egress only, so the agent still replays the tool from the raw input; the store and the readers never see it.

### Cut an event that is too large

A long command, a pasted file or a wide tool result can make one event larger than the receiver accepts. `eventBatchHandler` refuses a body past 512 KiB, and a consumer's own receiver may take less. A sink cuts the event before it posts, after the policy and the redactor, so a cut never brings a withheld field back and the redactor never rewrites the marker.

Two limits control the cut. `maxStringBytes` caps one string by its escaped JSON bytes, and `maxEventBytes` caps the serialized event. Both sinks accept them:

```ts
const sink = durableEventSink({
  url: 'https://app.example.com/api/agent/events',
  streamId,
  agent,
  maxStringBytes: 16 * 1024,
  maxEventBytes: 128 * 1024,
})
```

A cut value keeps one standard marker. A cut string ends with `… [truncated: 4096 bytes]`. A cut array keeps its first items and gains one marker item. A cut object keeps its first keys and gains one `$truncated` key. A value nested deeper than 32 levels is replaced by one marker string inside the object that held it, so the containing object is still mostly intact. `isTruncated` says whether a value was cut, and `truncationOf` returns how many JSON bytes it lost. Both look inside a field as well as at it, so an object whose nested value was cut answers `true`, and two cuts in one value add up. They also recognise a whole cut array or object field, not only a marker item inside it. A `$truncated` key in a user payload counts as a marker only when its text has the marker shape; otherwise the scan continues inside the object, so a real cut under it is still reported:

```ts
import { isTruncated, truncationOf } from '@byatlas/agent-sdk/remote'

const output = event.output
if (isTruncated(output)) console.log(`lost ${String(truncationOf(output))} bytes`)
```

Truncation cuts payload fields only. The event's `type`, its ids (`id`, `seq`, `callId`, `runId`), its thread and its tool name are kept, so a reader can still dedup the row and draw it. A resend of the same row cuts to the same bytes.

The defaults are 64 KiB per string and 256 KiB per event, which keeps one event under the receiver limit. A row that still does not fit becomes one durable `stream-error` marker, as described below. Raise a limit to keep more, and keep `maxEventBytes` under your receiver's body limit. A `maxEventBytes` smaller than one string also cuts that string further, so an event always fits when its own structure allows it.

Check it with a long tool result: post one event, read the batch, and confirm the cut field answers `isTruncated` with the size you expect.

### Post the durable log from the VM

The VM can crash between two batches, and the server can be down for longer than a retry. Neither may lose a row. `durableEventSink` sends the agent's own log, not its memory queue: it reads `agent.history()` after a cursor, posts the rows in batches, and moves the cursor only when the server answers `2xx`.

```ts
import { durableEventSink } from '@byatlas/agent-sdk/remote'

const sink = durableEventSink({
  url: 'https://app.example.com/api/agent/events',
  streamId,
  agent,
  redact: agent.redact,
  policy,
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
```

The cursor is the row's `seq`, held in the sink. It starts at `startCursor` when you pass one, else at the checkpoint the agent's runtime keeps for that thread and destination, else at `0`. A runtime with `checkpoint` (both shipped SQL runtimes have it) stores the cursor in its own store, so a wiped VM with a new log starts at `0` again and resends, while a restarted VM with the same log sends nothing it already sent. With `0` the sink sends the whole log again; that is safe because every row carries its own id and your `append` keys on it. **The log is the queue**: the only extra row is the checkpoint. Pass `checkpoint: { read, write }` to keep the cursor somewhere else. The sink reads only rows after its cursor, starts when you create it and polls every `intervalMs` while it is open, so a restarted VM sends its backlog before any new turn. A row is retried with a capped backoff until the server answers `stored` or `duplicate`; any other status or a declined batch, `409` included, keeps the cursor. The cursor advances past a row the policy withheld, and it is written only after the server accepted the batch, so a projection write that failed is resent instead of skipped. The runtime checkpoint lives on the agent's own thread row and is keyed by the destination, so two sinks on one thread never share an acknowledgement and a new stream on that thread resumes where the last one stopped. Pass `sinkId` to keep one identity when the URL changes; without a thread id on the agent, the cursor is kept on the stream id instead. `flush` and `close` wait for the checkpoint write they acknowledged. The poll and retry timers do not keep a finished process alive, and `close({ timeoutMs })` cancels a pending retry sleep as well as the poll, so a job that is done exits at once. `close` waits for the tail for that long, then stops, and `stats().pending` says how many rows the server still does not have.

Every batch fits the receiver: rows are split by serialized bytes under the same `MAX_BATCH_BYTES` limit `eventBatchHandler` enforces, whichever of `batchSize` and the byte limit is reached first. A single row larger than one body is withheld and posted as one `{ type: 'stream-error' }` event with `dropped: 1`, a stable `id` derived from the withheld row and that row's log `seq`, so a VM restart resends one marker and the hub's high-water dedup drops it even after its id leaves the remembered window; `stats().dropped` counts it and it is never retried forever. The UI adapters draw the marker: `toUIMessageStream` emits an error chunk for it, and `uiMessagesOf` returns it as an assistant message whose text names the loss, so a stored replay is not silently complete. `restoreChat` reads thread rows, so a marker stored beside them is not part of that projection.

`push` a stamped row or an `event` envelope only to wake the sink: the log is what sends that row, so a pushed row is not forwarded twice. Chunks, tool output and `turn-end` are the best-effort tail, filtered through the same event policy and redactor as `httpEventSink`. They keep the order the agent emitted them in: the sink notes the last row pushed before each live event, and merges the rows and the tail into one batch in that order. So a slow receiver gets everything that waited in a single post, a queued chunk reaches the store before its durable row, and a `turn-end` follows the log rows of its turn. A row pushed while the redactor holds text back waits for that text; the rows before it do not. Push every row the agent emits, as the loop above does, and only after `history()` can return it, which the SDK's own events already guarantee: without the rows the sink sends chunks first and holds each `step-end` and `turn-end` behind the rows it can read. A partially delivered live block is reconciled against its durable row, so the page draws an accepted prefix once and only the missing suffix from the row, and that suffix is not counted as live evidence for a later row. The buffer bounds what a dead network can hold; a failed batch of live events alone is counted in `dropped` because the durable row still carries the text, while live events that share a batch with a row are retried with it. `stats()` reports the accepted `batches` and `events`, the `failed` attempts, the `dropped` tail events, the `cursor`, and the `pending` rows.

| What             | Lives in                     | VM crashes                                       | Server down                      |
| ---------------- | ---------------------------- | ------------------------------------------------ | -------------------------------- |
| The agent log    | the agent's runtime          | kept                                             | kept                             |
| The server store | your `append` store          | every row arrives once after the restart         | retried until it lands           |
| The inbox        | your store, pulled by the VM | a repeated pull keeps one row per message id     | the next pull sends it again     |
| Live chunks      | the batch in flight          | lost; the row that follows carries the same text | best effort while the sink lives |

`httpEventSink` is still right when the events are only for the page: it keeps a bounded queue and never blocks a turn. Use `durableEventSink` whenever a stored replay must be complete.

### Project the stored events

`eventSource({ stored, live, after })` yields the stored events in order, then an optional live tail. Each stored entry is `{ cursor, event }`. `live` is a function that gets the cursor to resume at; a live entry at or below it is dropped instead of drawn twice. Give the result to `toUIMessageStream` for a stream, or to `uiMessagesOf` for the finished messages of every stored turn. `uiMessagesOf` returns the same messages `restoreChat` returns for the same thread and options, real `role: 'user'` messages included, so a page that reloads keeps the user's turns without a marker. Do not pass a bare array of `RemoteEvent`s to `toUIMessageStream`: an array means stored _thread rows_ from `agent.history()`, so it projects the wrong shape.

```ts
import { uiMessageStreamResponse, uiMessagesOf } from '@byatlas/agent-sdk'
import { eventSource, remoteEvents } from '@byatlas/agent-sdk/remote'

const rows = await db.agentEvent.findMany({
  where: { streamId },
  orderBy: { cursor: 'asc' },
})
const stored = rows.map((row) => ({ cursor: row.cursor, event: row.event }))

const messages = await uiMessagesOf(eventSource({ stored }))

export const GET = async () =>
  uiMessageStreamResponse(
    eventSource({
      stored,
      live: (after) => remoteEvents({ url: liveUrl, streamId, after }),
    }),
    { includeToolInputs: true, includeToolResults: true },
  )
```

The live endpoint must count in the same cursor space as your store, so its `?after=<n>` skips exactly what the replay already has. An in-process `remoteHandler` hub counts from zero on every start, so it only matches a store that never restarted. When the server may restart, or runs serverless, follow the store instead.

### Follow the store instead of the hub

The store is the only thing a restarted server and a serverless request share. Read the live tail from it too: `storedTail` polls your store after a cursor and yields the rows, so `eventSource` continues where the replay stopped no matter which process writes, and no matter how many times the server restarted.

```ts
import { eventSource, storedTail } from '@byatlas/agent-sdk/remote'
import { resumableUIMessageStreamResponse, resumeFromOf } from '@byatlas/agent-sdk'

const rowsAfter = async (id: string, cursor: number) =>
  (
    await db.agentEvent.findMany({
      where: { streamId: id, cursor: { gt: cursor } },
      orderBy: { cursor: 'asc' },
    })
  ).map((row) => ({ cursor: row.cursor, event: row.event }))

const allRows = (id: string) =>
  db.agentEvent
    .findMany({ where: { streamId: id }, orderBy: { cursor: 'asc' } })
    .then((rows) => rows.map((row) => ({ cursor: row.cursor, event: row.event })))

export const GET = async (request: Request) =>
  resumableUIMessageStreamResponse(
    eventSource({
      stored: await allRows(streamId),
      live: storedTail({
        read: (cursor) => rowsAfter(streamId, cursor),
        signal: request.signal,
      }),
    }),
    {
      includeToolInputs: true,
      includeToolResults: true,
      resumeFrom: resumeFromOf(request),
    },
  )
```

This example route projects the whole log on every request: `stored` is every row of the stream, not the rows after a cursor. It is the smallest correct route, and it costs O(log). The store-backed route below keeps a snapshot per message and reads only the open message. `storedTail` reads immediately, then every `intervalMs` (1000 ms by default) while the store is quiet, and again immediately while rows keep coming. A quiet stream sends no bytes, so lower `intervalMs` for a snappier page, and keep a keep-alive in front of a proxy that closes an idle stream. `signal` ends the tail when the request goes away.

The stored replay follows every `turn-end` in the log. Two stored turns produce two assistant messages, with the same ids and parts a live reader saw on the same events.

### Resume after a reload or a dropped connection

A phone locks, a proxy closes an idle stream, a person reloads the page. The page must then continue with no gap and no repeat. The unit of resume is one AI SDK message: a reconnect replays the open message from its `start` chunk, and `useChat` replaces it by id. That is the AI SDK's own resume contract.

The route writes a resume token on every SSE frame as `id: <token>`. A token is opaque: it is a `ResumeToken` string, and `parseResumeToken` reads it back as a `ParsedResumeToken`. Build one with `resumeTokenOf`, and hash a projection with `projectionFingerprintOf`. It carries the chunk position where the message began, the store row cursor where that message's snapshot starts, a content hash of that row, and a hash of the projection version and options. The route accepts a token only when the store holds the snapshot of exactly that message start and the snapshot's row hash matches the token's: a token that does not parse, whose hash does not match this route's options, that names a message this store no longer holds, that came from a different log, or that is ahead of the store, is ignored and the whole log replays from zero. `useChat` still rebuilds that correctly because it replaces each message by id. `resumeFromOf(request)` reads the token from the `Last-Event-ID` header, else from a `resumeFrom` query parameter, and returns `undefined` when the request has neither.

The fast path lives in a stream store. `RemoteEventStore` is the port: append rows with a monotonic cursor, read after a cursor, and optionally keep projector snapshots, message entries and their coverage cursor. The port is small on purpose. Every rule above it, from serializing projector state to building tokens, lives in the SDK, so every adapter behaves the same. A store without the optional methods still works and reads the whole log, which is the behaviour before snapshots.

Ship an adapter for your backend:

```ts
import {
  kvEventStore,
  memoryEventStore,
  sqlEventStore,
  ESqlDialect,
} from '@byatlas/agent-sdk/store'
import { postgresEventStore } from '@byatlas/agent-sdk/store/postgres'
import { sqliteEventStore } from '@byatlas/agent-sdk/store/sqlite'

const memory = memoryEventStore()
const sqlite = sqliteEventStore('./streams.sqlite')
const postgres = postgresEventStore({ db: pool })
const generic = sqlEventStore({ query: prismaQuery, dialect: ESqlDialect.Postgres })
const kv = kvEventStore({ client: upstash })
```

`sqlEventStore` covers Postgres, MySQL and SQLite over one `query(sql, params)` function, so Prisma `$queryRawUnsafe`, Drizzle, Neon, PlanetScale, Turso and D1 plug in without a new adapter. It assigns a cursor and writes the row in one statement, so two appenders can never publish a cursor whose row is not committed; the next append reads the store after them. `kvEventStore` covers Redis, Upstash, Vercel KV, Cloudflare KV and Durable Objects; it dedups a batch before it allocates, reserves each cursor before it writes the row and writes the head last, so a retry of a batch whose write failed repairs it. Its allocation is read-modify-write, so keep one writer per stream and retry a failed batch before appending new rows, which the durable sink already does. A store you write yourself can prove itself with the contract kit on `@byatlas/agent-sdk/testing`:

```ts
import { expect, test } from 'bun:test'
import { eventStoreContract } from '@byatlas/agent-sdk/testing'

for (const conformance of eventStoreContract(() => myEventStore()))
  test(conformance.name, conformance.run)
```

Snapshots are derived from committed rows, keyed by `{ streamId, fingerprint, kind, rowCursor, position }`, and written when the server appends. `eventBatchHandler({ store })` does that for you. A message-start snapshot has `kind: 'start'` and is the only kind a resume token may name; the head snapshot at the end of an append has `kind: 'head'` and only seeds the next derivation. Every snapshot and message write is idempotent, so a batch the store already holds is re-derived on its retry: a projection write that failed after the rows committed is repaired instead of being skipped. The handler answers `2xx` only after the rows and their projection writes are committed, so an acknowledged batch is a fully derived one. A projection also persists its index coverage: the highest row whose message entries are complete. A reload and scroll-back trust the index only up to that row and project the rows above it fresh, then put both in one ordered list before they page. They never use the index's id set as an allowlist, so a failed or in-flight projection write cannot make a page silently omit a message. A store without coverage falls back to the whole log. Reads stay pure. Two appenders that write the same snapshot write the same row, so a race cannot store a wrong state.

### Let a migration own the tables

The SQL adapters create their four tables and two indexes on first use. A role that may not CREATE in the schema, which is the normal setup when a migration role owns the tables, gets `permission denied for schema public` from that statement even when every table already exists: Postgres checks the schema privilege before it looks at `IF NOT EXISTS`. Turn the DDL off and let your own migration create the tables. The DDL the store would have run is the export, so the two cannot drift:

```ts
import { ESqlDialect, eventStoreSchema, sqlEventStore } from '@byatlas/agent-sdk/store'
import { postgresEventStore } from '@byatlas/agent-sdk/store/postgres'
import { sqliteEventStore } from '@byatlas/agent-sdk/store/sqlite'

for (const statement of eventStoreSchema({ dialect: ESqlDialect.Postgres, tablePrefix: 'stream_' }))
  await prisma.$executeRawUnsafe(statement)

const postgres = postgresEventStore({ db: pool, tablePrefix: 'stream_', createTables: false })
const sqlite = sqliteEventStore({ path: './streams.sqlite', createTables: false })
const generic = sqlEventStore({
  query: prismaQuery,
  dialect: ESqlDialect.Postgres,
  createTables: false,
})
```

Run the statements in the order they come back. The table statements carry `IF NOT EXISTS` in every dialect. The index statements are `CREATE INDEX IF NOT EXISTS` on Postgres and SQLite, and the plain `CREATE INDEX` on MySQL, which has no idempotent form; the store still ignores a duplicate index. `createTables` defaults to `true`, so an adapter that owns its schema needs no change. With it `false`, the first call needs the tables to exist, and a missing table is an error from your database rather than one the store swallows.

### Serve the stream in one call

`resumableRoute` reads the token, restores the message's snapshot, reads only the rows after it, and follows the store with the same tail `storedTail` uses:

```ts
import { eventBatchHandler, resumableRoute } from '@byatlas/agent-sdk/remote'
import { ESqlDialect, sqlEventStore } from '@byatlas/agent-sdk/store'

const store = sqlEventStore({ query, dialect: ESqlDialect.Postgres })
const projection = { includeToolInputs: true, includeToolResults: true }

export const receive = eventBatchHandler({ store, token: process.env.AGENT_TOKEN, projection })

export const stream = (request: Request, id: string) =>
  resumableRoute({ store, streamId: id, options: projection })(request)
```

On the page, use `ResumableChatTransport` from `@byatlas/agent-sdk/remote`. It is a `DefaultChatTransport` that keeps the last `id:` it read and sends it as `Last-Event-ID` when `useChat` reconnects. It reads that `id:` with the SDK's own `parseResumeToken`, so the token the route writes is the token it keeps, including the projection fingerprint the route compares:

```tsx
'use client'

import { useChat } from '@ai-sdk/react'
import { ResumableChatTransport } from '@byatlas/agent-sdk/remote'
import type { UIMessage } from 'ai'
import { useState } from 'react'

export const Thread = (props: { id: string; messages: UIMessage[]; resumeFrom: string }) => {
  const [transport] = useState(
    () => new ResumableChatTransport({ api: '/api/chat', resumeFrom: props.resumeFrom }),
  )
  const { messages } = useChat({ id: props.id, messages: props.messages, transport, resume: true })
  return messages.map((message) => <p key={message.id}>{message.parts.length} parts</p>)
}
```

`useChat` reconnects with `GET /api/chat/<id>/stream`, so mount the route at `app/api/chat/[id]/stream/route.ts`. It reconnects on mount with `resume: true`, and again when the tab becomes visible after a network drop. Keep one transport per chat: the transport holds that chat's resume token.

Send a message outside this stream. Post it with [`enqueueRemote`](#draw-it-on-the-page) or your own route, then call `resumeStream()` from `useChat` if the stream has ended. Do not return the resumable stream from the `POST` that `sendMessage` makes: `useChat` reads a `POST` reply as one new message and does not reset on a new message id, so the replay would merge older parts into it.

For a reload, render the last messages on the server with `resumePointOfStore`. It reads only the rows of the messages it returns, because it starts at the snapshot of the oldest of them:

```ts
import { resumePointOfStore } from '@byatlas/agent-sdk/remote'

const { messages, resumeFrom } = await resumePointOfStore({
  store,
  streamId: id,
  last: 50,
  options: projection,
})
```

Scroll back with `messagesBefore`, which reads only the page it returns. Pass the first message you already show as `before`:

```ts
import { messagesBefore } from '@byatlas/agent-sdk/remote'

const older = await messagesBefore({
  store,
  streamId: id,
  before: messages[0]?.id ?? '',
  limit: 50,
})
```

These messages are stream messages: with `includeUserMessages` a user message is a `data-user-message` part inside the assistant message, not a `role: 'user'` message as in `uiMessagesOf`. Do not mix the two lists in one chat. A user message that still waits for its first reply is not in `messages` yet: the stream draws it when the reply starts, as a live stream does. For the same reason, text the redactor holds back at the end of a block appears with the next row; a log that stops without its `turn-end`, such as after a VM crash, never shows that held tail.

A reader that does not use `useChat`, such as `readUIMessageStream` over `fetch`, follows the same rule: keep the last `id:`, drop the last message you built, and read the stream again with that token. `resumableUIMessageStream` returns the same chunks as `ResumableUiChunk` objects, the chunk and its `resumeFrom` token, when you write the response yourself without a store. `ResumableUiStreamOptions` is `UiStreamOptions` plus `resumeFrom` and an optional `projectionKey`.

A token is valid only for the same projection. Keep three things fixed:
- the options: a different `includeToolInputs` or `includeUserMessages` gives different chunks;
- the SDK version: a release can change the projection, so a page open across a deploy replays the whole stream until it reloads;
- the store: the token carries the content hash of the row its snapshot starts after, so another log with the same row cursor and chunk position replays the whole stream instead of resuming into it.

The hash covers the include flags, the status and whether `redact` and the option functions are present. It cannot hash a function's body, so pass `projectionKey` when you change your own `redact` or option function, and change the string on the release that changes it.

A helper that reads an iterable instead of a store, `resumePointOf`, is still exported from `@byatlas/agent-sdk`. It projects the whole log and returns the same token, for a caller that keeps the log elsewhere.

Pass the request's `signal` to `resumableRoute` or `storedTail`. Cancelling the response alone does not wake a tail that waits on a quiet store, so the signal is what stops its polling when the page goes away.

### Long conversations

No path reads the whole log once the store keeps snapshots and message entries. These are the rows each path reads at any conversation length:

| Path                             | Rows read                                                  |
| -------------------------------- | ---------------------------------------------------------- |
| a reconnect in the open message  | the rows of that message after its snapshot, plus new rows |
| a reload of the last 50 messages | the rows of those 50 messages                              |
| scroll-back of 50 messages       | the rows of those 50 messages                              |
| a sink poll with no new rows     | none                                                       |
| a VM restart with its checkpoint | none                                                       |

The table holds while a turn is a message. A maintenance agent often runs one turn of thousands of steps and tens of thousands of rows, and then those paths read that whole turn: a reload of the last twenty messages reads every row of the run, a reconnect replays the run from its first chunk, and scroll-back walks the run the same way. Pass `messagePer: 'step'` to every call that reads the stream to page by step instead:

```ts
const options = { messagePer: 'step' as const, includeToolResults: true }
const point = await resumePointOfStore({ store, streamId, last: 20, options })
const route = resumableRoute({ store, streamId, options })
```

One message is then one model step, named `<run id>#<step index>`, and the table holds with "step" where it says "message": a reconnect reads the open step's rows after its snapshot, a reload of the last 20 steps reads those 20 steps' rows, and scroll-back reads the page it returns. A step of four calls is ten rows, so a reload of 20 steps reads about 200 rows of a 50,000-row turn. A turn that stopped before it answered still draws one message, with `interrupted` or `error`, and no rows. The option is part of the projection fingerprint, so snapshots, message entries, coverage and tokens of one mode are never read by the other, and a store is re-derived once when a consumer switches. Set it once in the options object every call shares and never read a stream in both modes: the message ids differ, so the page would draw every message again. [One message per step](./ui-stream.md#one-message-per-step) has the id scheme and where the turn metadata lands.

On the VM, the durable sink reads after its cursor. `agent.history({ after })` reads only rows past a log sequence, pages through them when the runtime holds more than one page, and `sqliteRuntime` and `postgresRuntime` answer it with an index; a runtime without `loadAfter` filters `load`, which is today's behaviour. The stored rows carry `prevHash`, so a suffix verifies every link from the cursor row's own predecessor instead of from genesis, and reports a broken link rather than closing it. Chain continuity is checked on the stored rows, so a valid row the current schema no longer knows still advances the chain; only a real broken link is rejected. A writer that resumes a log keeps the stored tail as its predecessor even when the row before its next one is a plugin body the writer's schema no longer declares, so the continued log stays readable as a suffix. The sink keeps its cursor in the agent runtime's `checkpoint` on the agent's own thread row, keyed by the destination, so a restart reads nothing it already sent and two sinks to different receivers never share an acknowledgement. Because the row belongs to the thread, a run that opens a new stream with a stable `sinkId` resumes where the previous stream stopped instead of resending the thread log. Pass `sinkId` when one receiver moves between URLs. `flush` and `close` wait for the checkpoint write of the batch they acknowledged, and the sink retries the highest unsaved cursor on every poll: a failed write stays pending instead of being dropped, `flush` rejects with the write error while it cannot be saved, and `close` retries until `closeTimeoutMs` and then rejects if the cursor is still unsaved. A slow write that is still running at the close deadline is not an error, because the next start resends from the stored cursor and the row ids dedup. Pass `checkpoint: { read, write }` when the cursor must live elsewhere; without either the sink starts at `0` and the row ids dedup the resend.

The rows in the table are rows a reader returns. `memoryEventStore` also counts every row and index entry it examines, and `countingEventStore` over it reports that exact work, so a change that scans the log instead of seeking it fails the counting tests. For any other adapter `countingEventStore` counts the rows each operation returns and one per index lookup: a lower bound that cannot see a scan inside the adapter's own query, so prove the seek with your backend's query plan instead.

### Deliver messages into the sandbox

A staff reply or a GitHub comment has to reach the VM, and the VM may not be awake. The server keeps the inbox; the VM pulls it when it boots or when the server execs it. `inboxHandler` serves the list and the ack.

```ts
import { inboxHandler } from '@byatlas/agent-sdk/remote'

export const handler = inboxHandler({
  token: process.env.AGENT_TOKEN,
  pending: (streamId) => db.message.findMany({ where: { streamId, ackedAt: null } }),
  ack: async ({ streamId, ids }) => {
    const { count } = await db.message.updateMany({
      where: { streamId, id: { in: ids } },
      data: { ackedAt: new Date() },
    })
    return count
  },
})
```

`GET ?stream=<id>` answers `{ messages }` of `InboxMessage`: `id`, `text`, and optional `lane` and `from`. `POST { streamId, ids }` answers `{ acked }`.

Inside the VM, `pullInbox` reads the list, enqueues each message with its id as the idempotency key, then acks them:

```ts
import { pullInbox } from '@byatlas/agent-sdk/remote'

const { enqueued, pending } = await pullInbox({
  url: 'https://app.example.com/api/agent/inbox',
  streamId: 'trip',
  token: process.env.AGENT_TOKEN,
  agent,
})
```

The enqueue is durable, so a message that is delivered twice is one inbox row. `enqueued` counts the messages the pull read and handed to the inbox, so a repeat pull reports the same count while the idempotency key keeps one row; `pending` is how many messages wait in the inbox after the pull, so it does not grow on a repeat. A failed ack is not an error: the next pull returns the same message and the idempotency key dedups it again. The SDK starts no timer; pull when the VM boots, when the server execs it, or from a webhook.

A restarted VM must take the thread's lease before it resumes. The previous process holds it for the lease period (15 seconds by default), so `agent.resume()` throws `RuntimeBusyError` until then: retry it, or let `sqliteRuntime`/`postgresRuntime` retry for you. Read `runtime.status(threadId)` to know whether the thread is recoverable.

`pullInbox` sets `requestId` to the message id, so a reader can place the message where the agent read it, the same marker `includeUserMessages` emits. An id is a key and is never redacted, so never put a secret or user data in a `requestId`. When the message arrives some other way, `laneDraftOf` builds the same row yourself: `agent.enqueue(laneDraftOf({ text, lane, from, requestId }))`.

## Authenticate the caller

There is no auth scheme of our own. Pass `token` and both handlers require `Authorization: Bearer <token>`. Pass `authorize(request)` when you already have a session or a signature to check: it wins over `token`, returns `true` or `false`, and may be async. The clients send `token`, and `headers()` adds anything else your gateway needs.

Authorize the stream id, not only the request. A stream id is not proof of ownership.

## Upgrading from 0.37

The durable sink's cursor row now belongs to the agent's thread instead of the stream it posts. A consumer whose one thread opens a new stream per run (a run id, or a fresh ingest URL, with a stable `sinkId`) used to start every stream at `0` and resent the whole thread log into it; the rows were stored again in the new stream because row-id dedup is per stream. It now resumes from the thread's own cursor, so only new rows are sent.
1. **The runtime row is keyed by the thread, not the stream.** The sink reads and writes `runtime.checkpoint` with `agent.threadId` instead of `streamId`, with the same `durable-sink:<sinkId ?? url>` key. An `agent` passed to `durableEventSink` may now carry `threadId`; a `createAgent` agent already reports it. An agent that reports no thread id keeps the old stream-scoped row, so a hand-built agent that wants one cursor across streams must add `threadId`.
2. **An old checkpoint is not read.** A cursor written under the stream-scoped row is ignored, so an in-place upgrade resends once from `0`; the row ids dedup that resend inside the same stream. No migration is needed.

## Upgrading from 0.34

Resume tokens replace chunk positions, and the store port adds the fast paths. These changes can break a consumer:
1. **`resumeFrom` is a token string, not a number.** `ResumableUiStreamOptions.resumeFrom`, `ResumableChatTransport`'s `resumeFrom`, `ResumableUiChunk.resumeFrom` and `ResumePoint.resumeFrom` are strings. `resumeFromOf(request)` returns the token, or `undefined` when the request has none. The token is `a2.<position>.<rowCursor>.<rowHash>.<fingerprint>`: it also carries the content hash of the row its message snapshot starts after, so a token from another log replays the whole stream. A token that does not parse, or whose hash does not match the route's options, replays the whole stream instead of throwing.
2. **`resumePointOf` returns the token of the last message.** Its `messages` and `resumeFrom` are otherwise the same. The iterable form does not use snapshots, so it still projects the whole log.
3. **A store backend is now a port.** `RemoteEventStore` and `memoryEventStore` are exported from `@byatlas/agent-sdk/store`, with `sqlEventStore`, `kvEventStore`, `sqliteEventStore` and `postgresEventStore` in their own entry points. Your Prisma or Drizzle queries can become a store without a new adapter.
4. **`eventBatchHandler` takes a store.** `eventBatchHandler({ store, projection })` appends and derives snapshots. The `append` callback form still works, and an append callback that wants the fast paths calls `appendProjection` itself. The store-backed handler answers `2xx` only after the rows and their projection writes are committed.
5. **The durable sink keeps a checkpoint in the agent runtime.** `agent.history(options)` takes `{ after }`, and the sink passes it. `prevHash` is now persisted on stored rows, so an after-cursor suffix verifies every link from the first row's own predecessor and reports a damaged link instead of closing it. The key is `durable-sink:<url>`, so two sinks on one thread to different receivers never share a cursor; pass `sinkId` to keep one identity when the URL changes. A cursor written under the old `durable-sink` key is not read, so an in-place upgrade resends once from `0` and the row ids dedup. Rows written before this release have no `prevHash`, and the sink falls back to a whole-log read for them. The sink writes its acknowledged cursor through the runtime's `checkpoint` and only after the server accepted a batch; a runtime without `checkpoint` starts at `0` and the row ids dedup the resend. The highest unsaved cursor stays pending and is retried on every poll; `flush` rejects with the write error while it cannot be saved, and `close` retries until its deadline and then rejects. Pass `checkpoint: { read, write }` to keep the cursor elsewhere; `startCursor` still overrides both.
6. **One call serves the stream.** `resumableRoute({ store, streamId, options })` returns a fetch handler. `resumePointOfStore({ store, streamId, last, options })` and `messagesBefore({ store, streamId, before, limit, options })` replace a whole-log reload and scroll-back. They combine the covered indexed prefix with a fresh projection of the uncovered suffix and never use the index as an allowlist, so a lagging projection cannot drop a message. `messagesBefore` returns `[]` for an unknown `before` on every adapter. A store that keeps message entries should also implement `putCoverage`, `coverage` and `messageAt`: without coverage the index is not trusted, and without `messageAt` scroll-back reads the whole log.
7. **The contract kit is public.** `eventStoreContract(makeStore)` on `@byatlas/agent-sdk/testing` proves your own adapter.
8. **A high-water `GET ?stream=<id>` answer is gone.** It never shipped; the checkpoint above replaces it.
9. **The SQL event store changes its snapshot key and its read.** The snapshot primary key now includes `kind`, so a head snapshot and a start snapshot at the same cursor and position both survive; `snapshotAt` returns the start. Existing tables from an earlier 0.34 build must be recreated. `read` returns `head` from a scalar subquery instead of `MAX(cursor) OVER ()`, so a one-row page does not scan the rest of the stream. A projector snapshot now also records the content hash of the row it starts after, so snapshots from an earlier 0.34 build are ignored and the stream replays from zero once.
10. **`messagesFrom` is gone.** `resumePointOfStore` and `messagesBefore` build their pages directly.

## Upgrading from 0.33

Nothing breaks. `uiMessageStreamResponse`, `eventSource({ after })` and `storedTail` keep their behaviour. To let a page resume a store-backed stream, change the UI stream route in three steps:
1. Read every row of the stream for `stored`, not the rows after the page's `after`. A replay that starts in the middle of the log cannot rebuild the open message.
2. Return `resumableUIMessageStreamResponse(events, { ...options, resumeFrom: resumeFromOf(request) })` instead of `uiMessageStreamResponse`. Remove the route that returned the newest store cursor, and the client code that sent it as `after`: the SSE `id:` replaces both.
3. On the page, pass `new ResumableChatTransport({ api, resumeFrom })` to `useChat` and set `resume: true`. Render a reload from `resumePointOf` with the route's options, not from `uiMessagesOf`.

A `resumeFrom` is a chunk position, not a store cursor, so do not mix the two values.

## Upgrading from 0.28

Nothing breaks. `toolTitleOf`, `toolGroupSummaryOf`, `parseUnifiedDiff` and every reader keep their names and their output, and the documented examples still produce the same sentences. This release adds a shared view layer under them. `@byatlas/agent-sdk/tool-view` returns a `ToolView` per call with a typed target, a typed measure, the detail as data and the elapsed time as a number. `@byatlas/agent-sdk/tool-view/react` and `@byatlas/agent-sdk/tool-view/react-native` add unstyled parts with open state, approvals and accessibility; React and React Native are optional peers, so an install without them keeps working. One behaviour changes: `toolGroupSummaryOf` now counts a command whose output has a non-zero `exitCode` as failed, so the same group reports `1 failed` where 0.28 reported none. See [Headless tool calls](./headless.md).

## Upgrading from 0.27

0.28 cuts an event at egress by default: a string longer than 64 KiB, an array or object with more than 1000 items or keys, or a value deeper than 32 levels gains a truncation marker. A consumer that needs the whole text must raise `maxStringBytes` and `maxEventBytes` on both sinks. A consumer that already truncates run events itself can remove that wrapper and read `isTruncated`/`truncationOf` instead. The markers never replace a protocol field: `type`, the ids, `callId`, `runId`, `threadId` and the tool name survive at every envelope level, including a nested `{ type: 'event', event }` row and a live `{ type: 'chunk', chunk }`; a tool input shrinks as a payload and keeps its marker. The prebuilt bash output is one foreground shape, so `ToolOutputOf<'bash'>` has `exitCode` and no background arm, and `isToolPart(part, 'bash', { state: 'output-available' })` narrows a part to a complete input and its output. A custom `redact` now receives each string field rather than a whole tool input or output object. The prebuilt bash and file tools now return their structured output from `execute` (`output.exitCode`, `output.path`, `output.diff`) instead of a string; the model still reads the same text when the tools run through the agent or the AI SDK. That text is a plain `modelText` field on the output, so a serialized AI SDK UI history keeps it, and `convertToModelMessages(messages, { tools })` sends the same bytes; without the `{ tools }` argument the model receives the serialized output object instead, because only the tool's `toModelOutput` produces the prose. A failed stored result no longer matches `isToolEvent`; use `isToolFailure`, and use `toolEventOf` for the legacy `{ type: 'event', event }` envelope. An `output-error` part now requires a complete input, or no input at all. One reader now serves a live part and a stored row, and `@byatlas/agent-sdk/tool-parts` is a browser-safe entry for it, so a client component imports no Node builtin: replace your two ad-hoc readers with `isToolPart`, `isToolEvent`, `isToolFailure` and `toolEventOf`, and title a call with `toolTitleOf` or `toolGroupSummaryOf`; `parseUnifiedDiff` and `EUnifiedDiffLine` read an edit result. See [Draw tool calls](./tool-parts.md).

## Upgrading from 0.26

0.27 changes a few contracts. Make these changes when you upgrade a remote consumer.
1. **`agentFor` needs `status()`.** It returns an object with `enqueue()` and `status(): Promise<{ pendingInputs: number }>`, or `undefined`. An `Agent` already has both; an enqueue-only adapter must add `status()` so the reply's `pending` is a count rather than an inbox receipt id.
2. **Re-key the event store on the row id.** `batchRowsOf` gives each row its own `id`, also inside an older `{ type: 'event', event: row }` envelope. Key on `(streamId, id)`; a batch stores many rows, so `(streamId, epoch, seq)` cannot dedup them. Before the first whole-log resend, backfill the key of rows stored under the old recipe, or leave the durable sink off for that stream: the first replay has no matching row ids and would store the log twice.
3. **Reload now returns the user's messages.** `uiMessagesOf` over stored events returns `role: 'user'` messages with the record id and `metadata.requestId`, the same messages `restoreChat` returns. Remove any code that merged them by hand or keyed messages on assistant run ids. `includeUserMessages` now only affects the live markers.
4. **A live iterable projects settled rows.** If the iterable ends after text deltas but before `assistant-said`, `uiMessagesOf` no longer returns the stream-derived partial message. Read the stored rows for the finished messages.
5. **A bare array of live events throws `SdkInputError`.** An array is a stored thread; pass an iterable for a live stream or real stored rows.
6. **A structured result lives in `metadata.output`.** The `final_answer` call is hidden, so read the validated result from `metadata.output` on the message. `redact` now applies to it, live and restored.
7. **Bash is foreground only.** The SDK bash schema drops `background` and `input`, and an unsupported call now runs as a foreground call. Cloud keeps its old schema.
8. **Errors and inbox results are typed.** `remoteEvents` and `pullInbox` throw `RemoteHttpError` or `RemoteStreamEndedError`; `pullInbox` also returns `pending`, while `enqueued` still counts messages read.
9. **A duplicate answer is explicit.** `eventBatchHandler` answers `{ stored: false, duplicate: true }` for a verified duplicate and `{ stored: false, duplicate: false }` for a declined batch, and the durable sink advances only on `stored` or `duplicate`. Return `'duplicate'` (or `{ stored: false, duplicate: true }`) from `append` for a row you already have; a bare `{ stored: false }` now means the sink should retry.
10. **Follow the store, not the hub, for the live tail.** `remoteHandler`'s hub counts `after` per process, so it is silent after a restart. Use `storedTail` with `eventSource`, as [Follow the store instead of the hub](#follow-the-store-instead-of-the-hub) shows; re-keying the store alone leaves an empty tail.

## Why not Workflow World streams

Workflow World streams (`workflow` v5) would fit the shape, but they bring the Workflow build step, a deployment target and their own client. This transport is three functions over `fetch`, works in any runtime that has fetch and a `ReadableStream`, and adds no dependency to a consumer who only wants the UI stream. If you already run Workflow, put `remoteHandler` behind a World stream: the events are plain JSON either way.

## Check it yourself

Run the example. It starts a local server, sends one turn through the sink and prints what the page received:

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/anthropic zod@4
cp node_modules/@byatlas/agent-sdk/examples/remote.ts .
bun remote.ts
```

Check five things:
1. The printed event count equals the number of events the agent emitted, in order.
2. Kill the server before the turn and start it again within a second or two. `durableEventSink` retries, `stats().pending` returns to zero and no event appears twice. A longer outage is safe too: the sink reads the agent's log again and resends every row the server does not have.
3. Kill the VM in the middle of a turn, then start it again on the same runtime file. The server holds every row once, in order.
4. Post the same enqueue twice with one idempotency key. `pending` does not grow.
5. Point `remoteEvents` at `?after=2` and check that the first two events do not appear.

Then run the resume example. It needs no model key:

```sh
cp node_modules/@byatlas/agent-sdk/examples/remote-resume.ts .
bun remote-resume.ts
```

It stores two turns, cuts the first read of the stream after 28 frames, reconnects with the last `id:` it read, and prints `rebuilt equals uninterrupted: true`. Change the cut to any other frame count: the result must stay `true`.

Then run the long-conversation example. It needs no model key and no server:

```sh
cp node_modules/@byatlas/agent-sdk/examples/long-conversation.ts .
bun long-conversation.ts
```

It appends 20,000 rows to `memoryEventStore`, prints how many rows a reload of 10 messages read, then reconnects through `resumableRoute` with a snapshot and prints how many rows that read. Both numbers stay far below 20,000.

## See a working example

[Open the complete remote transport](../examples/remote.ts). It runs a real agent, a durable sink, a local server and a page reader in one file, with `basePath: '/api/agent'`.

[Open the loop-in-a-sandbox wiring](../examples/remote-sandbox.ts). It stores batches through `eventBatchHandler`, follows the store with `storedTail`, projects it with `uiMessagesOf` and `toUIMessageStream`, and pulls an inbox with `pullInbox`.

[Open the resume example](../examples/remote-resume.ts). It serves `resumableUIMessageStreamResponse` over HTTP, reads it with `ResumableChatTransport`, and checks the rebuilt messages against `resumePointOf`.

[Open the long-conversation example](../examples/long-conversation.ts). It appends 20,000 rows to a memory store, derives snapshots, and prints the rows a reload and a reconnect read.
