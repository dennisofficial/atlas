# Cookbook: build a web chatbot

Ask for three days in Rome. As the itinerary appears in your browser, decide to spend the last day outside the city. Your next message says only `Make the last day a day trip.` How does the chatbot know where you’re starting from?

Build a Next.js trip planner with [Vercel AI SDK UI](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot). React’s `useChat` keeps the messages on screen. An Atlas agent keeps the conversation in SQLite. The browser will send just the new question and a chat ID, even on the second turn.

You need Bun to install packages, Node.js 24 to run Next.js and an OpenAI-compatible model that streams chat completions. This is a local, single-user app. It needs no tools or Atlas Cloud account.

## 1. Set up the App Router

Start in an empty directory. Create each file named above a code block. When a filename repeats, append the block to that file.

```sh
bun add next@16 react@19 react-dom@19
bun add @byatlas/agent-sdk ai@7 @ai-sdk/react@4 @ai-sdk/openai-compatible zod@4
bun add -d typescript@5 @types/node@24 @types/react@19 @types/react-dom@19
mkdir -p app/api/chat
```

The SDK selects a SQLite driver at runtime. Let Node load the SDK directly instead of asking Next.js to bundle the driver.

`next.config.ts`

```ts
export default {
  serverExternalPackages: ['@byatlas/agent-sdk'],
}
```

Give the page a root layout. The layout stays on the server. Only the chat needs to handle input and update as text arrives.

`app/layout.tsx`

```tsx
import type { ReactNode } from 'react'

export const metadata = { title: 'Trip planner' }

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ font: '1rem/1.5 system-ui', color: '#343434' }}>{children}</body>
    </html>
  )
}
```

## 2. Give each chat its own thread

In the [terminal chat](./streaming-chat.md), one agent lives for the whole conversation. Here, every question starts a new HTTP request. Share the model and database across requests, but don’t share one agent across visitors.

`app/api/chat/route.ts`

```ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { asAiSdkAgent, createAgent, sqliteRuntime } from '@byatlas/agent-sdk'
import { createAgentUIStreamResponse } from 'ai'
import { z } from 'zod'

const provider = createOpenAICompatible({
  name: 'local',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
})
const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')
const database = sqliteRuntime('./chat.sqlite')
```

Create a handle for the requested thread. `createAgent` doesn’t call the model. When the turn starts, Atlas loads the earlier messages for that `threadId` from the database.

`app/api/chat/route.ts`

```ts
function planner(threadId: string) {
  return createAgent({
    model,
    runtime: database,
    // Reuse the chat ID, not the ID of the latest message.
    threadId,
    systemPrompt: [
      'Plan short trips. Keep the destination from earlier messages.',
      'Output only the itinerary, one short line per day. No XML tags or introduction.',
      'Start with Day 1: followed by the city and one activity.',
    ].join('\n'),
  })
}
```

If you use a new thread ID for every message, the planner won’t know about Rome. If you hard-code one ID, a second tab can change the first tab’s itinerary.

## 3. Stream one reply from the route

AI SDK UI represents a message as a list of parts. This planner accepts one text part from a user. Reject empty text, attachments and other roles before starting a turn.

`app/api/chat/route.ts`

```ts
const textPart = z.object({ type: z.literal('text'), text: z.string().trim().min(1).max(4000) })
const chatRequest = z.object({
  id: z.string().regex(/^[\w-]{1,64}$/),
  message: z.object({
    id: z.string().min(1).max(64),
    role: z.literal('user'),
    parts: z.tuple([textPart]),
  }),
})
```

Wrap the planner with `asAiSdkAgent`. This gives Vercel’s [createAgentUIStreamResponse](https://ai-sdk.dev/docs/reference/ai-sdk-core/create-agent-ui-stream-response) an agent it can call. The helper starts the turn and converts the stream into UI message events. Don’t call `agent.send()` first. That would submit the question twice.

`app/api/chat/route.ts`

```ts
export async function POST(request: Request) {
  const body = chatRequest.safeParse(await request.json().catch(() => null))
  if (!body.success) return new Response('Expected one text message.', { status: 400 })

  const { id, message } = body.data
  const agent = planner(id)
  return createAgentUIStreamResponse({
    agent: asAiSdkAgent(agent),
    uiMessages: [message],
    // Interrupt the Atlas turn when the server sees the browser disconnect.
    abortSignal: request.signal,
    sendReasoning: false,
  })
}
```

The response body is still streaming when `POST` returns. Keep the database open. The next request can reuse it.

## 4. Send only the new message

Start the page with `'use client'`. Import the hook and transport here, not the model or the database. The API key stays on the server.

`app/page.tsx`

```tsx
'use client'

import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport, type UIMessage } from 'ai'
import { useState, type SubmitEvent } from 'react'

const transport = new DefaultChatTransport({
  api: '/api/chat',
  prepareSendMessagesRequest: ({ id, messages }) => ({
    // Keep the transcript on screen, but send only this turn to Atlas.
    body: { id, message: messages.at(-1) },
  }),
})
```

By default the [transport](https://ai-sdk.dev/docs/ai-sdk-ui/transport) posts the whole `messages` array. `prepareSendMessagesRequest` changes the request body without removing anything from React. The adapter reads the latest user text. It doesn’t import earlier browser messages into a new Atlas thread.

## 5. Render the live reply

`useChat` updates the assistant message as each piece arrives. Read its current text parts on each render. You don’t need to parse server-sent events or append the finished answer yourself.

`app/page.tsx`

```tsx
function Message({ message }: { message: UIMessage }) {
  const text = message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n')
  if (!text) return null

  return (
    <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
      <strong>{message.role === 'user' ? 'You' : 'Planner'}</strong>
      <br />
      {text}
    </p>
  )
}
```

Keep the draft separate from `messages`. The traveller can type the next question while the planner responds, but must finish or stop the current turn before sending it.

`app/page.tsx`

```tsx
export default function Page() {
  const [draft, setDraft] = useState('')
  const { messages, sendMessage, status, stop, error } = useChat({ transport })
  const busy = status === 'submitted' || status === 'streaming'

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = draft.trim()
    if (!text || busy) return
    setDraft('')
    void sendMessage({ text })
  }

  return (
    <main style={{ maxWidth: '38rem', margin: '3rem auto', padding: '0 1rem' }}>
      <h1>Trip planner</h1>
      {messages.length === 0 && <p>Try “Plan three days in Rome.”</p>}
      {messages.map((message) => (
        <Message key={message.id} message={message} />
      ))}
      {busy && <p role="status">Planning…</p>}
      {error && (
        <p role="alert">Could not finish the plan. Check the model server and try again.</p>
      )}
      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8 }}>
        <input
          aria-label="Message"
          placeholder="Ask the planner"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={4000}
          style={{ flex: 1, minWidth: 0, padding: 10, font: 'inherit' }}
        />
        {busy ? (
          <button type="button" onClick={() => void stop()}>
            Stop
          </button>
        ) : (
          <button type="submit" disabled={!draft.trim()}>
            Send
          </button>
        )}
      </form>
    </main>
  )
}
```

`submitted` covers the wait before the stream starts. `streaming` covers the reply. Stop cancels the browser request. It doesn’t delete the conversation or undo text already saved.

## 6. Check the follow-up

Start your model server. Substitute its base URL, including `/v1`, and model ID. Set `MODEL_API_KEY` only if the server requires one. Run Next.js with Node:

```sh
export MODEL_BASE_URL=http://127.0.0.1:8080/v1
export MODEL_ID=qwen3
node node_modules/next/dist/bin/next dev --hostname 127.0.0.1
```

Open `http://127.0.0.1:3000` and the Network tab in your browser’s developer tools.
1. Send `Plan three days in Rome.` Watch one reply grow under **Planner**.
2. Send `Make the last day a day trip.` Inspect the second `POST /api/chat`. The chat ID should match the first request. The message ID should differ. The body should contain no mention of Rome, but the new plan should still start there.
3. Open another tab. Check that its first request has a different chat ID. Try **Stop** during a long answer. You should be able to send another question.

For example, a local Qwen run changed the last line from `Day 3: Rome - Enjoy a pasta dinner at a local restaurant` to `Day 3: Rome - Day trip to Florence`. The destination can vary. If the planner forgets the city, compare the two chat IDs and check that both requests opened the same SQLite file.

Reloading starts a new chat because the hook generates a new ID. SQLite still holds the old thread. To reopen it, save the chat ID, load the [committed history](./conversations.md) on the server and supply the corresponding `id` and `messages` to `useChat`. The live stream won’t replay old replies.

**Before sharing this app:** A chat ID is not proof of ownership. Authenticate the caller and look up the thread by both account and chat ID. Limit request size and rate, and allow only one active request per thread. Keep `chat.sqlite` out of source control. For hosts without persistent local disk, use a shared [PostgreSQL runtime](./durable.md#pick-a-backend).

## See a working example

Compare your [chat route](../examples/web-chat/app/api/chat/route.ts), [React page](../examples/web-chat/app/page.tsx), [layout](../examples/web-chat/app/layout.tsx) and [Next.js configuration](../examples/web-chat/next.config.ts) with the complete example.

To run it beside your version, stop the first server. From the directory with the dependencies and environment settings above:

```sh
cp -R node_modules/@byatlas/agent-sdk/examples/web-chat ./planner
node node_modules/next/dist/bin/next dev planner --hostname 127.0.0.1
```
