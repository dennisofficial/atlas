# Getting started

This page installs the SDK, creates an agent, sends a message, streams the reply and reads the
final text.

## Install

```sh
npm i @byatlas/agent-sdk ai @ai-sdk/anthropic zod
```

The SDK requires Node 20 or later, or Bun. Set the provider key that the AI SDK provider reads. For
Anthropic, set `ANTHROPIC_API_KEY`.

## Create an agent

An agent needs one model. Pass the Vercel AI SDK model object.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  systemPrompt: 'You are a concise assistant.',
})
```

`createAgent` returns an `Agent`. Keep one agent for one thread. See
[Conversations](./conversations.md).

## Send a message

`send` runs one turn and resolves with a `TurnOutcome`.

```ts
const outcome = await agent.send('What is the capital of France?')
console.log(outcome.status)
```

`outcome.status` is `completed` on a normal end. Read the other values in
[Conversations](./conversations.md#turn-outcomes).

## Read the reply

Use `lastText` for the text of the last assistant message, or `history` for the whole record.

```ts
console.log(await agent.lastText())
```

## Stream the text

Subscribe to the `chunk` event. A text delta carries its text in `chunk.text`.

```ts
agent.on('chunk', (event) => {
  if (event.chunk.type === 'text-delta') process.stdout.write(event.chunk.text)
})
```

Read every event in [Events](./events.md).

## Add a tool

Pass a record of AI SDK tools. The key is the name the model calls.

```ts
import { tool } from 'ai'
import { z } from 'zod'

const weather = tool({
  description: 'Return the current weather for a city.',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => `${city} is 18 C`,
})

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: { weather },
})
```

Read [Tools](./tools.md) for effects, deferred tools and full control with `SchemaTool`.

---

Next: [Models](./models.md) · [Tools](./tools.md) · [Conversations](./conversations.md)

Full runnable example: [`examples/basic.ts`](../examples/basic.ts)
