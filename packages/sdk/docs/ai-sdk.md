# Vercel AI SDK

Use the AI SDK in either direction. Pass an AI SDK **model** into `createAgent` to run the Atlas loop. Wrap the resulting Atlas **agent** with `asAiSdkAgent` when another library expects an AI SDK 7 agent. You don’t need the adapter just to use a provider.

| If you need…                                                  | Use…                                                                        |
| ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| An OpenAI-compatible endpoint, Anthropic or a custom provider | A [model](./models.md) in `createAgent({ model })`                          |
| Validated output, detailed spend, message lanes or files      | Native `agent.send()` and a [TurnResult](./conversations.md#turn-outcomes)  |
| An AI SDK result or live stream                               | `adapter.generate()` or `adapter.stream()`                                  |
| A React chat route                                            | `createAgentUIStreamResponse` and [the web chatbot cookbook](./web-chat.md) |
| A stored thread, or a run in another process, as UI chunks    | [`toUIMessageStream`](./ui-stream.md) and [`remoteEvents`](./remote.md)     |

## Generate or stream

Keep both handles. The adapter does not create a second thread.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { asAiSdkAgent, createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({ model: anthropic('claude-opus-4-5') })
const adapter = asAiSdkAgent(agent, { id: 'planner' })

const plan = await adapter.generate({ prompt: 'Plan three days in Rome.' })
console.log(plan.text)

const reply = await adapter.stream({ prompt: 'Make the last day a day trip.' })
for await (const part of reply.fullStream) {
  if (part.type === 'error') throw part.error
  if (part.type === 'text-delta') process.stdout.write(part.text)
}
console.log(await reply.finishReason, await agent.status())
```

`id` labels the adapter. It is **not** the Atlas `threadId`. Use one thread per conversation and one active adapter request per thread. With a new agent per HTTP request, reopen the same [store or runtime](./storage.md) with the same `threadId`.

`generate` rejects on a failed Atlas turn. With `stream`, consume `fullStream` to see errors, tool calls and approval requests, or use `textStream` when you only need text. `await reply.text` reads the combined text. Don’t append it to text you already rendered.

Every snippet here takes a provider model. `scriptedModel` from `@byatlas/agent-sdk/testing` runs the same calls with a fixed reply and no key; see [Test your agent](./testing.md).

Each adapter call wraps an Atlas turn, which can include several model steps. The AI SDK still sees one step, and the adapter reads the turn’s own committed records: a reply the model cut short reports `length`, and `usage` is the sum of every step in the turn. A step that reported no counts leaves the usage fields `undefined` rather than zero. Use [Atlas events](./events.md) for per-step progress and native [turn controls](./controls.md) for limits. The adapter disables the outer AI SDK retries. Atlas still applies its [model retry policy](./models.md#retry).

## Read the validated result

The AI SDK parses nothing of its own here. `output` is the raw assistant text, the AI SDK’s default output mode. When the agent declares an output schema, the adapter also gives you Atlas’s validated value on `atlasResult`, without running the turn twice.

```ts
import { z } from 'zod'

const trips = asAiSdkAgent(
  createAgent({
    model: anthropic('claude-opus-4-5'),
    output: z.object({ days: z.array(z.string()) }),
  }),
)
const plan = await trips.generate({ prompt: 'Plan three days in Rome.' })
console.log(plan.output)
console.log(plan.atlasResult.output?.days)
```

With a stream, `atlasResult` is a promise that settles when the turn ends. Await it after you consume the stream:

```ts
const reply = await trips.stream({ prompt: 'Make the last day a day trip.' })
for await (const part of reply.fullStream) if (part.type === 'error') throw part.error
const turn = await reply.atlasResult
console.log(turn.status, turn.output, turn.spend)
```

`atlasResult` is the native [turn result](./conversations.md#turn-outcomes): `status`, `text`, `spend`, the validated `output` and `stopReason`. It resolves for a completed, interrupted or approval-paused turn, so `status` is the one you branch on. It rejects when the turn failed, including a reply that doesn’t match your schema (`SdkOutputError`). Because `generate` rejects in the same cases, it unwraps the result for you and only `stream` needs the promise. Awaiting `atlasResult` is optional: a caller that only reads `text` never sees the rejection.

`asAiSdkAgent` returns an `AtlasAiSdkAgent`. Its type parameters are the tool set and the output type inferred from your schema. `generate` and `stream` return the AI SDK result plus `atlasResult`. One AI SDK step represents the entire Atlas turn, even if it includes several model calls.

An approval-paused turn resolves with `status: 'paused'`, the waiting `callId` and no `output`. Answer it as shown below; the tool does not run until then.

## What goes into the thread

- A string `prompt` sends that text. For a model-message array in `prompt` or `messages`, the adapter scans backwards for user text or an approval response. It joins multiple text parts in that user message with newlines.
- It doesn’t import older turns, system instructions or assistant replies. Set `systemPrompt` on `createAgent`. To start a new conversation, change the thread, not the browser transcript.
- The adapter accepts text, not file or image parts. Use [native attachments](./conversations.md#send-an-image-or-a-file) for a document or screenshot. A missing usable message, an unsupported user part or text mixed with an approval answer can raise `SdkUnsupportedError`.
- `createAgentUIStreamResponse` accepts UI messages, validates them and converts them to model messages. For a text-only chat, send the latest user message. An approval reply instead comes from an assistant tool part. Don’t filter it out.

## Approve a tool call

Suppose a planner can reserve a train ticket. Let the model propose a destination. Wait for a person before executing the tool. The following tool only simulates a reservation.

```ts
import { tool } from 'ai'
import { z } from 'zod'

const tools = {
  reserve: tool({
    description: 'Simulate a train reservation. No tickets are purchased.',
    inputSchema: z.object({ destination: z.string() }),
    execute: async ({ destination }) => `Demo reservation for ${destination}`,
  }),
}
```

Pass `tools` to `createAgent` for execution and to `asAiSdkAgent` for the AI SDK’s declarations. Passing tools only to the adapter does not install them in Atlas. The adapter marks executed calls as provider-executed. Don’t run them again in the client.

```ts
const planner = createAgent({
  model,
  tools,
  toolApproval: { reserve: 'user-approval' },
})
const booking = asAiSdkAgent(planner, { tools })
const proposal = await booking.generate({ prompt: 'Reserve a train to Rome.' })
const request = proposal.content.find((part) => part.type === 'tool-approval-request')
```

A `finishReason` of `stop` doesn’t mean a reservation was made. Look for `tool-approval-request` and check `await planner.status()` for `awaiting-approval`. Show `request.toolCall.toolName` and `request.toolCall.input` to the reviewer. Use `request.approvalId`, not a message ID, for their answer.

```ts
if (request) {
  const approved = await askReviewer(request.toolCall)
  const answer = await booking.generate({
    messages: [
      {
        role: 'tool',
        content: [
          {
            type: 'tool-approval-response',
            approvalId: request.approvalId,
            approved,
            providerExecuted: true,
          },
        ],
      },
    ],
  })
  console.log(answer.text, await planner.status())
}
```

Here `askReviewer` is your own UI and returns a boolean. Approval runs the recorded call. Denial returns a refusal to the model without executing the tool. Another request may follow. Don’t also call `planner.respondToApproval()` for the same answer.

When you answer with `adapter.stream()`, the stream reports the result for the original `toolCallId` without repeating its `tool-call`. A denial emits `tool-output-denied`, not `tool-error`. `useChat` updates the existing tool part. If you consume UI chunks yourself, pass the assistant message with the decision to `readUIMessageStream({ stream, message })` and replace that message as updates arrive.

Run [the complete approval example](../examples/ai-sdk.ts) with an OpenAI-compatible model that supports tool calls. Use the [web chatbot model settings](./web-chat.md#9-check-it-yourself). The first run denies the proposed call, the second approves a new proposal. Only the second run should return a demo reservation.

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
cp node_modules/@byatlas/agent-sdk/examples/ai-sdk.ts .
bun ai-sdk.ts
bun ai-sdk.ts --approve
```

## Send an answer from React

The [web chatbot](./web-chat.md) sends one message per request: user text or an assistant approval decision. This shorter example uses the default `useChat` transport instead, which posts `{ id, messages, … }`. Let the hook submit the updated assistant message once the approval has an answer.

```tsx
'use client'

import { useChat } from '@ai-sdk/react'
import { isToolUIPart } from 'ai'

export function Planner() {
  const { messages, addToolApprovalResponse, sendMessage, status } = useChat({
    sendAutomaticallyWhen: ({ messages }) =>
      messages
        .at(-1)
        ?.parts.some((part) => isToolUIPart(part) && part.state === 'approval-responded') ?? false,
  })
  const pending = messages
    .at(-1)
    ?.parts.filter(isToolUIPart)
    .find((part) => part.state === 'approval-requested')

  if (pending?.state === 'approval-requested') {
    const id = pending.approval.id
    return (
      <section>
        <pre>{JSON.stringify(pending.input, null, 2)}</pre>
        <button onClick={() => void addToolApprovalResponse({ id, approved: true })}>
          Approve
        </button>
        <button onClick={() => void addToolApprovalResponse({ id, approved: false })}>Deny</button>
      </section>
    )
  }
  return (
    <button
      disabled={status !== 'ready'}
      onClick={() => void sendMessage({ text: 'Reserve a train to Rome.' })}
    >
      Request a reservation
    </button>
  )
}
```

This excerpt shows the decision controls for one tool. Keep the transcript, error and stop controls from the cookbook. In a multi-tool UI, show the tool name too. Accept one answer per pending Atlas call. The adapter can find the outstanding call among prior answers, but duplicate answers for that same pending call in one message are unsupported.

On the server, authorize the caller and look up the owned `threadId` from the chat ID. Recreate the planner with the **same** model, tools, policy and persistent runtime. For an approval, verify the reviewer has permission and compare the ID against the pending call on that thread. Trust the recorded inputs, not arguments posted by the client. Then return the UI stream:

```ts
import { createAgentUIStreamResponse } from 'ai'

return createAgentUIStreamResponse({
  agent: asAiSdkAgent(planner, { tools }),
  uiMessages: messages,
  abortSignal: request.signal,
  sendReasoning: false,
})
```

## Cancellation and reconnects

Pass `abortSignal` for cancellation or `timeout` for an AI SDK deadline. When the signal reaches the active adapter, it calls `agent.interrupt()`. For an intentional pause or cancellation, use the [Atlas lifecycle methods](./durable.md#pause-stop-or-check-a-thread) on the owning handle. Both can end the stream as `interrupted`; read the thread status to decide what to do next.

Forwarding `request.signal` treats a network disconnect as cancellation. To finish the turn after the tab closes, use a separate server-side signal as in the [web chatbot](./web-chat.md). After a reconnect, call [`restoreChat({ agent })`](./conversations.md#restore-a-chat-after-a-refresh) on the server and initialize `useChat` with the same ID and the restored messages. This restores committed replies and pending decisions, not individual token deltas. Don't send the prompt again.

When the agent is not in the same process, or you want the saved thread as a chunk stream rather than JSON, use [`toUIMessageStream`](./ui-stream.md). It composes with `createUIMessageStreamResponse`, keeps parity with `restoreChat`, carries each user message when you pass `includeUserMessages`, and accepts [remote events](./remote.md).
