# Vercel AI SDK

Use the AI SDK in either direction. Pass an AI SDK **model** into `createAgent` to run the Atlas loop. Wrap the resulting Atlas **agent** with `asAiSdkAgent` when another library expects an AI SDK 7 agent. You don’t need the adapter just to use a provider.

| If you need…                                                  | Use…                                                                        |
| ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| An OpenAI-compatible endpoint, Anthropic or a custom provider | A [model](./models.md) in `createAgent({ model })`                          |
| Validated output, detailed spend, message lanes or files      | Native `agent.send()` and a [TurnResult](./conversations.md#turn-outcomes)  |
| An AI SDK result or live stream                               | `adapter.generate()` or `adapter.stream()`                                  |
| A React chat route                                            | `createAgentUIStreamResponse` and [the web chatbot cookbook](./web-chat.md) |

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

Each adapter call wraps an Atlas turn, which can include several model steps. The adapter reports the most recent finish chunk’s usage, not an itemized bill for the whole turn. Use [Atlas events](./events.md) for per-step progress and native [turn controls](./controls.md) for limits. The adapter disables the outer AI SDK retries. Atlas still applies its [model retry policy](./models.md#retry).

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

Run [the complete approval example](../examples/ai-sdk.ts) with an OpenAI-compatible model that supports tool calls. Use the [web chatbot model settings](./web-chat.md#6-check-the-follow-up). The first run denies the proposed call, the second approves a new proposal. Only the second run should return a demo reservation.

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
cp node_modules/@byatlas/agent-sdk/examples/ai-sdk.ts .
bun ai-sdk.ts
bun ai-sdk.ts --approve
```

## Send an answer from React

The [web chatbot](./web-chat.md) deliberately accepts only a user text part. To support approvals, change **both** sides of that contract. Use the default `useChat` transport, which posts `{ id, messages, … }`, instead of the cookbook’s custom single-message body. Let the hook submit the updated assistant message once the approval has an answer.

```tsx
'use client'

import { useChat } from '@ai-sdk/react'
import { isToolUIPart, lastAssistantMessageIsCompleteWithApprovalResponses } from 'ai'

export function Planner() {
  const { messages, addToolApprovalResponse, sendMessage, status } = useChat({
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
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

After a disconnect, check `agent.status()` and read `agent.history()` before resending anything. The durable record can contain a completed result even if the browser missed the last chunk. The SDK doesn’t replay deltas or restore React state. Rebuild the transcript from committed events and handle any outstanding approval before starting another turn.
