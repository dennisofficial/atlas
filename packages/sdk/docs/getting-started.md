# Getting started

This page installs the SDK, creates an agent, sends a message, streams the reply and reads the
final text.

## Install

```sh
npm i @byatlas/agent-sdk ai@7 @ai-sdk/provider@4 @ai-sdk/anthropic@4 zod@4
```

Every export and option is in the [SDK reference](https://docs.byatlas.io/sdk/reference).

Use Bun or Node 20+. For the optional [SQLite runtime](./durable.md), use Bun or Node 22.13+. The example uses Anthropic and reads `ANTHROPIC_API_KEY`. You can use [another provider](./models.md) instead.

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

`send` starts a turn and resolves with a `TurnResult`. Save the setup above and the call below in `basic.mjs`. Run `node basic.mjs` or `bun basic.mjs`.

```ts
const outcome = await agent.send('What is the capital of France?')
console.log(outcome.status, outcome.text)
```

`outcome.status` is `completed` on a normal end. Read the other values in
[Conversations](./conversations.md#turn-outcomes).

## Read the reply

Use `lastText` for the text of the last assistant message, or `history` for the whole record.

```ts
console.log(await agent.lastText())
```

## Stream the text

Subscribe to `chunk` **before** calling `send`. A text delta carries its text in `chunk.text`.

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

Next: [Models](./models.md) | [Tools](./tools.md) | [Conversations](./conversations.md) | [Durable workers](./durable.md) | [All guides](./README.md)

Full runnable example: [`examples/basic.ts`](../examples/basic.ts)
