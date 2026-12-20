# Cookbook: answer Slack mentions with your agent

Your team asks the on-call agent a question in Slack. The agent reads the thread, calls a tool, and answers in the same thread. Someone asks it to roll back a deploy, and it asks for approval first, with an Approve button in the channel.

You do not write a Slack adapter, a webhook parser or a streaming loop. The [Chat SDK](https://chat-sdk.dev/docs) owns the platform side: webhooks, message formatting, thread subscriptions and streaming. `chatAgent` from `@byatlas/agent-sdk/chat` connects one Chat SDK thread to one Atlas thread.

You need Bun, a Slack app with a bot token and a signing secret, and an OpenAI-compatible model that supports tool calls.

## 1. Install the Chat SDK, one adapter and the SDK

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
bun add chat@4 @chat-adapter/slack@4 @chat-adapter/state-memory@4
```

Create `chat.ts`. Add each TypeScript block below to it, in order.

`chat` is the Chat SDK core. The two adapter packages are optional peers of neither side: the Slack adapter talks to Slack, and the memory state adapter keeps thread subscriptions for one process. Use a Redis state adapter in production so a restart keeps the subscriptions.

## 2. Build the model, the store and the bot

```ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createMemoryState } from '@chat-adapter/state-memory'
import { createSlackAdapter } from '@chat-adapter/slack'
import { createAgent, fileStore, redactSecrets } from '@byatlas/agent-sdk'
import { chatAgent } from '@byatlas/agent-sdk/chat'
import { tool } from 'ai'
import { Chat } from 'chat'
import { z } from 'zod'

const provider = createOpenAICompatible({
  name: 'chat',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})

const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')

const SYSTEM_PROMPT = [
  'You are the on-call assistant for the platform team.',
  'Answer in at most three sentences, in plain text that reads well in a chat window.',
  'Use deployStatus when someone asks how a service is doing.',
].join('\n')

const store = fileStore('.atlas-chat')

const bot = new Chat({
  userName: 'atlas',
  adapters: { slack: createSlackAdapter() },
  state: createMemoryState(),
})
```

`createSlackAdapter()` reads `SLACK_BOT_TOKEN` and `SLACK_SIGNING_SECRET` from the environment. The bot user name is how the Chat SDK recognises a mention in text.

`store` holds the Atlas thread: the conversation, the tool calls and the pending approval. `fileStore` keeps one file per thread under `.atlas-chat`. A restarted process reads the same thread back.

## 3. Connect the bot to an Atlas agent

```ts
chatAgent({
  bot,
  redact: redactSecrets({
    values: [process.env.SLACK_BOT_TOKEN ?? '', process.env.MODEL_API_KEY ?? ''],
  }),
  agent: ({ threadId }) =>
    createAgent({
      model,
      threadId,
      store,
      analytics: false,
      systemPrompt: SYSTEM_PROMPT,
      tools: {
        deployStatus: tool({
          description: 'Read the deploy status of one service.',
          inputSchema: z.object({ service: z.string() }),
          execute: async ({ service }) => `${service}: healthy, version 3.4.0`,
        }),
        rollback: tool({
          description: 'Roll one service back to its previous version.',
          inputSchema: z.object({ service: z.string() }),
          execute: async ({ service }) => `${service}: rolled back`,
        }),
      },
      toolApproval: { rollback: 'user-approval' },
    }),
})
```

`chatAgent` registers three handlers on the bot. A new mention starts an Atlas turn and subscribes the thread. Each later message in that thread becomes another turn. An Approve or Deny button answers the tool approval.

The factory receives the Atlas `threadId`. It is `chat:` plus the Chat SDK thread id, for example `chat:slack:C0123:1712.0001`. The same Slack thread always maps to the same Atlas thread, so a restart or a second process reads the same conversation. The bridge builds one agent per thread on first use and reuses it. It keeps at most `maxAgents` (default 100) and closes the least recently used agent past that, so a busy workspace does not leak one agent per thread.

`redact` runs on every streamed chunk and on the final reply before either reaches the channel. The chunk is held back at a partial token, so a secret split across deltas never appears in an intermediate render either. Pass the agent's own `redact` here when you want one rule for the store and the channel. The bridge defaults to the agent's redactor when you omit the option.

An approval can only be answered by the person whose message started the paused turn. The bridge records that person when the turn pauses and refuses anyone else with a short notice. Pass `authorizeApproval({ user, thread, approval })` to decide yourself, for example to allow a channel owner; it may be async and its `approval` text is already redacted. With the default, a turn that paused in an earlier process has no recorded starter, so nobody can answer it until the next turn starts.

## 4. Serve the Slack webhook

```ts
export const handleSlackWebhook = async (request: Request): Promise<Response> =>
  bot.webhooks.slack(request)
```

The Chat SDK verifies the signature, parses the event and dispatches it. Mount `handleSlackWebhook` on the route you gave Slack. On a serverless host, pass the Chat SDK's `waitUntil` option so the reply can finish after the webhook returns. In Next.js it is `after(() => task)` from `next/server`; in another Vercel Function it is `waitUntil` from `@vercel/functions`.

## 5. Run it

```sh
export SLACK_BOT_TOKEN=xoxb-...
export SLACK_SIGNING_SECRET=...
export MODEL_BASE_URL=http://127.0.0.1:8080/v1
export MODEL_ID=qwen3
bun chat.ts
```

Mention the bot in a channel and ask how `api` is doing. The reply appears as it streams and is replaced once by the stored, redacted text when the turn ends. Ask it to roll back `api`: the agent pauses, and the bot posts a card with **Approve** and **Deny**. Click Approve, and the rollback runs in the same thread, then the agent answers.

Four things to try:
- Restart the process and send another message in the same thread. The agent remembers the earlier turns, because the thread is in `store`.
- Remove the `redact` option and ask the agent to print `SLACK_BOT_TOKEN`. The value reaches the channel. Put the redactor back.
- Pass `inbox: true`. Each message is now written to the agent's durable inbox with the platform message id as its key, and `resume()` starts the turn. A runtime with `features.idempotencyKey` is required.
- Delete the pending approval card's `toolApproval` entry. The rollback runs without asking.

## Limits of this integration

- The bridge sends text. A file or an image in the incoming message is not forwarded to the model. See [Conversations](./conversations.md#send-an-image-or-a-file) for attachments.
- Streaming redaction holds a partial token until the block ends, so a secret split across chunks does not pass in an intermediate render. The final edit redacts the whole stored reply as well.
- One agent per thread lives in the process until the bridge closes the least recently used one past `maxAgents`. Use a durable `store` and `runtime` so a restart, or a second process, continues the thread.
- An approval needs a platform that renders card buttons. With `approvals: false`, the bridge posts a plain notice that the tool will not run instead of unreachable buttons.
- Only the person whose message started the paused turn may answer its approval, unless you pass `authorizeApproval`. A thread that paused in an earlier process has no recorded starter, so its approval waits for the next turn.
- The thread is subscribed after the first mention. Unsubscribing is a Chat SDK call the application makes; the bridge does not decide it.

## Test it without Slack

The bridge touches three methods on the bot and three on the thread. You do not need Slack to run the documented flow. `ChatBot` and `ChatThread` are narrowed types, so a small fake satisfies them and a scripted model answers:

```text
import { createAgent } from '@byatlas/agent-sdk'
import { chatAgent } from '@byatlas/agent-sdk/chat'
import { scriptedModel } from '@byatlas/agent-sdk/testing'

const handlers: Record<string, Function> = {}
const bot = {
  onNewMention: (handler: Function) => (handlers['mention'] = handler),
  onSubscribedMessage: (handler: Function) => (handlers['message'] = handler),
  onAction: (_ids: string[], handler: Function) => (handlers['action'] = handler),
}
const posted: string[] = []
const thread = {
  id: 'T1',
  post: async (sent: string | AsyncIterable<string>) => {
    if (typeof sent === 'string') posted.push(sent)
    return { edit: async (text: string) => void posted.push(text), delete: async () => {} }
  },
  subscribe: async () => {},
}

chatAgent({
  bot,
  agent: () => createAgent({ model: scriptedModel(['Hi there.']), analytics: false }),
})
await handlers['mention'](thread, {
  id: 'm1',
  text: 'hello',
  author: { userId: 'U1', userName: 'dennis' },
})
await new Promise((resolve) => setTimeout(resolve, 100))
console.log(posted)
```

`posted` holds `Hi there.`. Cast the fake to `ChatBot` and `ChatThread` from `@byatlas/agent-sdk/chat` when the compiler needs it. For an approval, put a step that calls a tool with `needsApproval: true`, then dispatch `handlers['action']({ actionId: APPROVE_ACTION, value: 'c1', thread, user })`.

## See a working example

[Open the complete Slack bot](../examples/chat.ts). It is the file above, with a webhook handler.
