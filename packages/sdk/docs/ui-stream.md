# Guide: draw a run with the AI SDK UI

`useChat` reads `UIMessageChunk` objects, not Atlas events. Until now the only bridge was `asAiSdkAgent`, which needs the agent in the same process. A saved thread, a worker in another container or a page that reconnects had no mapping at all.

`toUIMessageStream` is that one mapping. Give it stored thread rows, `agent.events()` or events that arrived over HTTP: each item is a `UiEvent`; the accepted input is `UiStreamSource`. The second argument is `UiStreamOptions`. It returns chunks the AI SDK already understands, so `readUIMessageStream`, `useChat` and `createUIMessageStreamResponse` work unchanged. `uiMessageStreamResponse` wraps it in a ready `Response`.

## Replay a saved thread

A stored thread holds `assistant-said`, `tool-called`, `tool-result` and approval rows. `restoreChat` turns them into UI messages today. `toUIMessageStream` turns the same rows into the same assistant messages as a chunk stream, so a page can paint a reload from a stream instead of a JSON body.

```ts
import { createAgent, toUIMessageStream, uiMessageStreamResponse } from '@byatlas/agent-sdk'
import { readUIMessageStream } from 'ai'

const agent = createAgent({ model, threadId: 'trip' })
const rows = (await agent.snapshot?.())?.rows ?? []

const response = uiMessageStreamResponse(rows, {
  includeToolInputs: true,
  includeToolResults: true,
})

for await (const message of readUIMessageStream({ stream: toUIMessageStream(rows) })) {
  console.log(message.id, message.parts.length)
}
```

Every `RestoreChatOptions` field is accepted, so the replayed assistant messages equal what `restoreChat` returns with the same options: the same message ids, text parts, dynamic tool parts, withheld results, `approval-requested` parts with their approval id, and `interrupted`, `stopped` or `handedOff` metadata. The chunk stream carries assistant messages only: the AI SDK builds assistant messages from a chunk stream, so the stream cannot start a user message. A user message is client state; seed it from `restoreChat` or from what the page already drew, or carry it with `includeUserMessages` below. When you need the full list, user messages included, read the same rows with `uiMessagesOf` instead. `includeAttachments` is accepted so one options object fits both calls, but it changes nothing here.

Without `status`, an outstanding approval is found in the rows. Pass `status` when the caller already has the thread status and wants the exact same decision `restoreChat` makes.

## Replay stored remote events

A run that happened in a sandbox is stored as raw events, not rows. `eventSource` wraps them for the same projection: it yields the stored events in order, then an optional live tail. Each stored entry carries the cursor the store assigned, so the live tail resumes where the replay ended and an overlapping event is dropped. The whole log is projected, so several turns keep every message.

```ts
import { uiMessagesOf } from '@byatlas/agent-sdk'
import { eventSource } from '@byatlas/agent-sdk/remote'

const stored = rows.map((row) => ({ cursor: row.cursor, event: row.event }))
const messages = await uiMessagesOf(eventSource({ stored }))
```

`uiMessagesOf` reads the events to the end and returns the final `ChatMessage[]`, for a server render or a transcript restore. It returns the same messages `restoreChat` returns for the same thread and options: real `role: 'user'` messages in thread order, with the record id, `metadata.requestId`, redacted text, the lane rule from `includeOtherLanes` and the attachments from `includeAttachments`, plus the assistant messages. `includeUserMessages` does not change a reload; it marks the live stream only. For a stream, pass the same `eventSource` to `toUIMessageStream`. An array means stored thread rows: an array that holds a live event, a chunk or any other item with no `seq` throws `SdkInputError`, which names the item.

## One message per step

A turn of thousands of tool calls is one message by default, so a page that reloads the last few messages reads every row of that turn, and a reconnect replays the turn from its first chunk. Pass `messagePer: 'step'` to draw one message per model step instead:

```ts
const response = uiMessageStreamResponse(rows, {
  messagePer: 'step',
  includeToolInputs: true,
  includeToolResults: true,
})
```

The option is `'turn'` by default, which is the behaviour every earlier release had. `'step'` is part of the same options object everywhere: `toUIMessageStream`, `uiMessageStreamResponse`, `uiMessagesOf`, `restoreChat`, `resumableRoute`, `resumePointOfStore` and `messagesBefore`.

One step is one model request: its reply, the calls it made and their results. A message is named `<run id>#<step index>`, where the index is that step's 0-based ordinal among the steps of the run which left a reply or a call in the log. The id is derived from the log alone, so a live stream, a replayed row sequence and a store reload agree on it, and a resume token keeps naming the same message. The derivation reads the same rows in every reader: a reply starts a step, and so does a call that follows the calls of the step before it. Results that open a run stay with the reply that answers them, so a turn resumed after an approval keeps the numbering its live stream used. A run whose steps a log dropped (a retried step that wrote nothing) folds those steps together, which keeps the ids identical on both sides rather than counting the gaps.

A step message carries its own `metadata.usage` when the log recorded it. Turn-level metadata lands on the last step message: `metadata.output` from the `final_answer` call, `stopped`, `interrupted` and `handedOff` from the reply that ended the turn, and `error` when the turn failed. A step that only called `final_answer` is still a step: when that call follows the calls of the step before it, it gets a message of its own with `metadata.output` and that step's `usage` and no visible parts, so the answer's message keeps the run's step numbering. A `final_answer` call in the step that already drew a reply lands on that step's message instead. A turn that drew no step at all — stopped or interrupted before the model answered — still yields one message with the id of its step 0, carrying `interrupted`, or `error` for a failed turn. A user-message marker still lands at the first part of the next message, which is the next step.

A live chunk and a live `step-start` carry the step they belong to, so a step whose `step-start` never arrived still opens its own message: its first chunk begins it, and the reply's row then lands in it instead of repeating its text. A step that left no row, because the model answered nothing, takes no number, and the marker after it belongs to the same step the log is waiting on. Every chunk and marker is best effort: the durable rows decide the ids and the final contents, and a chunk only adds the text its row confirms. So a log drawn without any chunk, with all of them, or with any subset of them in between yields the same messages.

Because the two modes draw different messages, the option is part of the projection fingerprint: snapshots, message entries, coverage and resume tokens of one mode are never read by the other. Switching an existing stream to `'step'` re-derives its projection once, on the first append or reload, and the old index entries are ignored. A projection that omits the option hashes exactly as it did before `'step'` existed, so every stored snapshot, entry and token of a consumer that never sets it still applies.

A step message starts at that step's first chunk or row: a text block begins at its first delta, so the stream never opens a message for text that the step did not write. Read [Long conversations](./remote.md#long-conversations) for what a reload, a scroll-back and a reconnect read in each mode.

## Show only the tool input you choose

A tool input can hold a file path, a command or a payload you would not put on a page. `includeToolInputs: true` shows all of them; the default shows only the input a pending approval needs, because a person cannot approve what they cannot see. When `true` is too much, pass a function. It gets the call and returns the value to show, or `undefined` to withhold it:

```ts
const response = uiMessageStreamResponse(rows, {
  includeToolInputs: (call) => {
    const input = call.input as { path?: string }
    return input.path === undefined ? undefined : { path: input.path }
  },
})
```

The function receives the call as stored: `callId`, `toolName` and `input`. What it returns is redacted and then sent as the part's input. The same option works on a live turn, on rows that arrived over JSON and in `restoreChat`, so a reload and a live stream show the same summary. A call that waits for a person always shows its whole input, whatever the function returns.

A producer can summarise before the event leaves its process. See [the event policy](./remote.md#decide-what-leaves-the-vm). A transformed event carries an `EventPolicyMark`, and every reader draws it unchanged: a `summary` input or result is shown as the part's value even when the reader's own option is off, and a `withheld` one is shown as absent. A summarised user message is drawn as the part the producer approved, whatever `includeUserMessages` says, and on a reload it keeps its place as a real `role: 'user'` message. A row the policy withholds is not stored, so a reload has no placeholder for it. A `text: withheld` mark means the producer removed assistant text or prose: a text part keeps its id and state with empty text. The reader does not call its function on a marked value, so a summary is never summarised twice.

## Carry the user messages

A page that streams a thread into `useChat` also needs the staff messages in it, in the order the agent saw them. The stream cannot start a user message: the AI SDK builds assistant messages from a chunk stream. It can carry a data part at the position the message arrived.

Pass `includeUserMessages: true` and each delivered user message becomes one `data-user-message` part with the message id as its part id. `restoreChat` returns the same messages, so the client reconciles a live marker with a restored message by id:

```ts
const response = uiMessageStreamResponse(agent.events(), { includeUserMessages: true })
```

The part data is a `StreamedUserMessage`: `id`, `lane`, `text`, `from`, `receivedAt` and `requestId`. `lane` is always set, and it is `ELane.Operator` for the person's own message, so a filter such as `(message) => message.lane === ELane.Operator` matches. `from` is set only for a lane that carries a sender. Text and sender pass through the redactor you pass as `redact`. A message from a lane other than the operator's is left out unless `includeOtherLanes` is set, the same rule `restoreChat` uses. A marker lands at the first part of the assistant message that follows it, so the client reads it between the two messages; a message with no reply yet lands at the end. A marked user message keeps its record `id` and `receivedAt`, and its approved part is drawn instead of its text, in a live stream and in `restoreChat` alike. `restoreChat` also puts the sender's `requestId` in the user message's `metadata`, so a restored message reconciles with its original request without replacing the record id.

`restoreChat` takes no `includeUserMessages`; it returns user messages as messages whatever the option says.

A page that reloads does not need the marker. `restoreChat` and `uiMessagesOf` return the user messages themselves, as `role: 'user'` messages in the order the agent saw them, with the record id in `id`, the sender's id in `metadata.requestId`, the redacted text, the lane rule and any attachments the options allow. `includeUserMessages` applies to the live stream only; a reload always carries real user messages, whatever the option says.

Name the part yourself when the page already listens for one:

```ts
const response = uiMessageStreamResponse(rows, {
  includeUserMessages: (message) => ({
    type: 'data-lotus-message',
    id: message.id,
    data: { messageId: message.id },
  }),
})
```

The function returns a `UserMessagePart`: a `data-` type, an id and the data. Return `undefined` to skip a message. The option is off by default, so a consumer that seeds user messages from `restoreChat` sees no change. `requestId` is the id the sender gave the message, such as the inbox message id a pull used as its idempotency key; it is `undefined` when the sender gave none.

## Follow a live run

`agent.events()` never ends on its own. `liveEvents` reads it until the current turn ends, which is the shape one HTTP request needs.

```ts
import { createAgent, liveEvents, uiMessageStreamResponse } from '@byatlas/agent-sdk'

const agent = createAgent({ model, threadId: 'trip' })

export const POST = async (request: Request) => {
  const body = (await request.json()) as { text?: unknown }
  if (typeof body.text !== 'string') return new Response('text is required', { status: 400 })
  const running = liveEvents(agent)
  const sent = agent.send(body.text)
  sent.catch(() => undefined)
  return uiMessageStreamResponse(running, { includeToolInputs: true, includeToolResults: true })
}
```

Create the stream before `agent.send`. The stream subscribes to the hub during construction, so the first delta is never missed. Do not `await agent.send` in a route: it resolves when the whole turn is over, and the response has already been sent. The `.catch` matters: a rejected send would otherwise be an unhandled rejection while the response streams. A send with no text rejects with `SdkInputError`, which is why the body is checked first.

Stock `useChat` does not post `{ text }`. Its `DefaultChatTransport` posts `{ id, messages, trigger, messageId }`, so read the last user message instead, or set `prepareSendMessagesRequest` to send `{ text }` yourself:

```ts
import { DefaultChatTransport } from 'ai'

const transport = new DefaultChatTransport({
  api: '/api/chat',
  prepareSendMessagesRequest: ({ messages }) => ({
    body: { text: messages.at(-1)?.parts.find((part) => part.type === 'text')?.text ?? '' },
  }),
})
```

[Build a chat page](./web-chat.md) does this end to end, with the transport, the chat id and the routes.

Every turn ends with exactly one `turn-end`, whatever the outcome: completed, failed, interrupted, stopped or a thrown error. So `liveEvents` ends on a failed turn too, and the reader reaches `done` without a timeout or a `reader.cancel()`.

A failed turn ends the stream like a completed one: `start` if nothing else opened the message, one `error` chunk carrying the failure message, then `finish`. The message is redacted, like every other text; with `redact` it may be replaced in full. `liveEvents` ends after one `turn-end`, however many turns were already open, so the `turn-end` of a turn that has passed is never counted.

`liveEvents(agent, { turns: 2 })` counts `turn-end` events from the moment the stream is created; its options are `LiveEventsOptions`. Use it only when one connection spans two turns, such as a page that opens the stream before it sends. It is not the approval recipe: a stream opened on a thread that already waits for an approval follows the continuation, so the default `liveEvents(agent)` ends on that continuation's own `turn-end`. Answer the approval on that stream:

```ts
export const POST = async (request: Request) => {
  const { callId, approved } = (await request.json()) as { callId: string; approved: boolean }
  const running = liveEvents(agent)
  agent.respondToApproval({ callId, approved }).catch(() => undefined)
  return uiMessageStreamResponse(running)
}
```

## One Response, or the chunks

`uiMessageStreamResponse(events, options)` is `createUIMessageStreamResponse({ stream: toUIMessageStream(events, options) })`. It sets `x-vercel-ai-ui-message-stream: v1` and the SSE headers. Use `toUIMessageStream` directly when you want the chunks:

```ts
import { createUIMessageStream } from 'ai'
import { liveEvents, toUIMessageStream } from '@byatlas/agent-sdk'

const stream = createUIMessageStream({
  execute: ({ writer }) => writer.merge(toUIMessageStream(liveEvents(agent))),
})
```

The chunks are plain `UIMessageChunk` objects, so a queue, a proxy or a test can inspect them.

## Resume a stream

A dropped connection or a reload can continue where the page stopped. `resumableUIMessageStream` reads a `ResumableUiSource`, the whole event log as an async iterable such as `eventSource({ stored, live })`, and returns `ResumableUiChunk` objects: the chunk, and the resume token of its AI SDK message. A token is opaque: it carries the chunk position where the message began, the store row cursor where its snapshot starts, the content hash of that row, and a hash of the projection options. `ResumableUiStreamOptions` adds `resumeFrom`, that token, and `projectionKey`, a string you change when your own `redact` or option function changes. The iterable form projects from the first event, so every tool input, approval and user marker is known again, and sends only the chunks from the message the token names. A token that does not parse, whose hash does not match the options, or whose message start is not in this log — including a log that shares the cursor and position but not the row — replays the whole stream.

With a store, the fast path lives in `RemoteEventStore` and `resumableRoute`, which restore the message's snapshot and read only the rows after it. See [Resume after a reload or a dropped connection](./remote.md#resume-after-a-reload-or-a-dropped-connection) and [Long conversations](./remote.md#long-conversations).

Two rules keep a position stable when the log grows. The stream adds no chunks when the source ends: a user message that waits for its first reply is drawn when the reply starts, as on a live stream. And when the log draws a part before any message opened, the stream opens one with the fixed id `atlas-stream-start`, so the page can replace it by id. An array of thread rows throws `SdkInputError`: its projection folds later results into earlier messages, so a position in it does not stay valid.

`resumableUIMessageStreamResponse` writes those frames as SSE, `id: <token>` then `data: <chunk>`, and ends with `data: [DONE]`. Read the request's token with `resumeFromOf`: it checks the `Last-Event-ID` header first, then the `resumeFrom` query parameter, and returns `undefined` for a missing value.

A failed turn or a `stream-error` notice is not an `error` chunk in the resumable stream. `useChat` stops reading a stream at its first `error` chunk, so one old failure would end every later replay. The stream carries the error text as message metadata instead, `metadata.error` on the message it is drawing at that point, and continues with the next turn.

For a reload, `resumePointOf(events, options)` reads the stored events to the end and returns a `ResumePoint`: the `messages` a server render shows, and the `resumeFrom` token of the last of them. Draw those messages, then resume from that token; the replay replaces the last message by its id. With a store, `resumePointOfStore` reads only the last messages and their rows.

Use the resumable stream for the reconnect `GET` only. `useChat` reads a `POST` reply as one new message and does not reset on a new message id, so a whole-log replay there would merge old parts into the new reply. [Resume after a reload or a dropped connection](./remote.md#resume-after-a-reload-or-a-dropped-connection) has the full route and page.

## What the stream carries

- Assistant text and reasoning as `text-*` and `reasoning-*` chunks. Reasoning is off unless `includeReasoning` is true.
- A tool call as `tool-input-available`, then `tool-output-available`, `tool-output-error` or `tool-output-denied`. The result chunks need `includeToolResults: true`, or a function that returns the value to show. The default withholds the result, so a completed call stays `input-available` and a card that reads that state keeps spinning.
- A call that waits for a person as `tool-approval-request` with the call id as its approval id. The tool name and input arrived just before it, in `tool-input-available`; the AI SDK's chunk carries no room for them.
- The message metadata flags, as `message-metadata` chunks.
- A user message as one `data-user-message` part when `includeUserMessages` is on.
- One `error` chunk when the turn failed, after the text the turn wrote and before `finish`.

A text or reasoning block that a live delta already streamed is not repeated when the committed `assistant-said` row arrives later. Each block is compared with the one that streamed, so a reply with two text blocks appears once, in order. The first chunk of a run is `start`, even when the run's first part is a tool call, so every part belongs to the message of its own turn.

A turn with a typed result draws no tool part. The SDK's `final_answer` call is internal: its input becomes the assistant message's `metadata.output`, live and replayed alike, and the message then ends with `finish` like any other. Read `metadata.output` in a chat page, or `result.output` on the server; see [Turn controls](./controls.md#get-a-typed-result).

## Redact a stream

Pass `redact` to rewrite text, reasoning, tool input, tool output, error text and an approval reason before a chunk leaves the process. The redactor holds the trailing partial token back, so a secret split across deltas still matches; the held text is released as one more delta at the block end.

```ts
const stream = toUIMessageStream(agent.events(), {
  includeToolInputs: true,
  includeToolResults: true,
  redact: redactSecrets({ values: [process.env.GITHUB_TOKEN ?? ''] }),
})
```

`agent.events()` and `agent.on()` are already redacted when the agent was built with `redact`. The option here is the last gate for a source you do not control, such as rows from another process.

## Check it yourself

Run the example against a model that supports tool calls. Compare its output with `restoreChat` on the same thread:

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
cp node_modules/@byatlas/agent-sdk/examples/ui-stream.ts .
bun ui-stream.ts
```

The first run prints the model's reply and stores the thread under `./threads`. Run it again: it prints the same reply from the store, with no model call. Its `GET` route returns the same rows as a stream, and the response header reads `v1`.

## Test the route without a key

Every route above runs on `scriptedModel` from `@byatlas/agent-sdk/testing`, so a test needs no provider key and no network. Build the agent with a scripted reply, open the stream, send, and read the chunks:

```ts
import { createAgent, liveEvents, toUIMessageStream } from '@byatlas/agent-sdk'
import { scriptedModel } from '@byatlas/agent-sdk/testing'
import type { UIMessageChunk } from 'ai'

const agent = createAgent({
  model: scriptedModel([{ text: 'Hello there.', streamMs: 20 }]),
  analytics: false,
})

const running = liveEvents(agent)
const sent = agent.send('Hello.').catch(() => undefined)
const chunks: UIMessageChunk[] = []
const reader = toUIMessageStream(running).getReader()
for (;;) {
  const next = await reader.read()
  if (next.done) break
  chunks.push(next.value)
}
await sent

const text = chunks.flatMap((chunk) => (chunk.type === 'text-delta' ? [chunk.delta] : [])).join('')
if (text !== 'Hello there.') throw new Error(JSON.stringify(chunks))
```

`getReader()` works in any runtime and needs no `DOM.AsyncIterable` in `lib`. Assert on the chunks, not on the whole body: a reply arrives as several `text-delta` chunks even without `streamMs`. `streamMs` spreads them over that many milliseconds, which is how a test sees the redactor hold back a partial token or `modelTimeoutMs` fire mid-reply. A step with `{ error: new Error('rate limited') }` fails the turn, so the same test checks the `error` chunk and the `finish` after it. When the test is about the HTTP response itself, call `await uiMessageStreamResponse(running).text()` and assert on the SSE lines. [Test your agent](./testing.md) lists the rest of the scripted model and the eval kit.

## Across a process boundary

When the agent runs in a worker and the page runs elsewhere, put the events on the wire first. [Run the agent in one process](./remote.md) covers the sink, the handler and the client, and ends with `toUIMessageStream(remoteEvents(...))`.

For a secret that must not reach the store or the UI, add [redaction](./redaction.md).

A chat id is not proof of ownership. Authenticate the caller, authorize the thread and the approval before you stream either one.

## See a working example

[Open the complete UI stream](../examples/ui-stream.ts). It defines a route handler, replays a saved thread and follows a live turn.
