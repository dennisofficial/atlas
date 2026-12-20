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

`uiMessagesOf` reads the events to the end and returns the final `ChatMessage[]`, for a server render or a transcript restore. It returns the same messages `restoreChat` returns for the same thread and options: real `role: 'user'` messages in thread order, with the record id, `metadata.requestId`, redacted text, the lane rule from `includeOtherLanes` and the attachments from `includeAttachments`, plus the assistant messages. `includeUserMessages` does not change a reload; it marks the live stream only. For a stream, pass the same `eventSource` to `toUIMessageStream`. Do not pass a bare array of remote events: an array means stored thread rows.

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

The part data is a `StreamedUserMessage`: `id`, `lane`, `text`, `from`, `receivedAt` and `requestId`. Text and sender pass through the redactor you pass as `redact`. A message from a lane other than the operator's is left out unless `includeOtherLanes` is set, the same rule `restoreChat` uses. A marker lands at the first part of the assistant message that follows it, so the client reads it between the two messages; a message with no reply yet lands at the end. A marked user message keeps its record `id` and `receivedAt`, and its approved part is drawn instead of its text, in a live stream and in `restoreChat` alike. `restoreChat` also puts the sender's `requestId` in the user message's `metadata`, so a restored message reconciles with its original request without replacing the record id.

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
  const { text } = (await request.json()) as { text: string }
  const running = liveEvents(agent)
  void agent.send(text)
  return uiMessageStreamResponse(running, { includeToolInputs: true })
}
```

Create the stream before `agent.send`. The stream subscribes to the hub during construction, so the first delta is never missed. Do not `await agent.send` in a route: it resolves when the whole turn is over, and the response has already been sent.

Every turn ends with exactly one `turn-end`, whatever the outcome: completed, failed, interrupted, stopped or a thrown error. So `liveEvents` ends on a failed turn too, and the reader reaches `done` without a timeout or a `reader.cancel()`. A failed turn ends with `finish` like a completed one; read the outcome from the `turn-end` event or from `send`'s promise.

`liveEvents(agent, { turns: 2 })` follows two turns, for a caller that answers an approval through the same stream. Its options are `LiveEventsOptions`.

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

## What the stream carries

- Assistant text and reasoning as `text-*` and `reasoning-*` chunks. Reasoning is off unless `includeReasoning` is true.
- A tool call as `tool-input-available`, then `tool-output-available`, `tool-output-error` or `tool-output-denied`.
- A call that waits for a person as `tool-approval-request` with the call id as its approval id, plus the tool name and input.
- The message metadata flags, as `message-metadata` chunks.
- A user message as one `data-user-message` part when `includeUserMessages` is on.
- An error as one `error` chunk.

A text or reasoning block that a live delta already streamed is not repeated when the committed `assistant-said` row arrives later. Each block is compared with the one that streamed, so a reply with two text blocks appears once, in order.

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

The response header reads `v1`, the printed text is the saved reply, and a second run replays it with no model call.

## Across a process boundary

When the agent runs in a worker and the page runs elsewhere, put the events on the wire first. [Run the agent in one process](./remote.md) covers the sink, the handler and the client, and ends with `toUIMessageStream(remoteEvents(...))`.

For a secret that must not reach the store or the UI, add [redaction](./redaction.md).

A chat id is not proof of ownership. Authenticate the caller, authorize the thread and the approval before you stream either one.

## See a working example

[Open the complete UI stream](../examples/ui-stream.ts). It defines a route handler, replays a saved thread and follows a live turn.
