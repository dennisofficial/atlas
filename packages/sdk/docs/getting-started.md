# Getting started

Build a small assistant that answers a question, remembers it and calls a weather tool. Create `basic.mjs` and append each code block in order. The file runs as JavaScript on Node.js or Bun.

## Install

```sh
npm i @byatlas/agent-sdk ai@7 @ai-sdk/provider@4 @ai-sdk/anthropic@4 zod@4
```

Every export and option is in the [SDK reference](https://docs.byatlas.io/sdk/reference).

Use Bun or Node.js 22+ for AI SDK 7. For the optional [SQLite runtime](./durable.md), use Bun or Node.js 22.13+. The example uses Anthropic. Set `ANTHROPIC_API_KEY` in your environment, or [choose another provider](./models.md). To try the SDK without a key, run the [local echo model](../examples/model-port.ts) with Bun.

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

`createAgent` returns an `Agent`. Only `model` is required in `CreateAgentOptions`. Keep one agent for one thread. See
[Conversations](./conversations.md).

The other options decide what the agent can do and what survives a restart: `tools`, `plugins`,
`toolApproval`; `store` or `runtime` with `threadId`; `output`, `maxSteps`, `maxCostUsd`, `timeoutMs`
and `stopWhen`; `analytics`; `cwd`; `contextRelief`; and `overrides` for a single loop dependency.
Each one is listed in the [SDK reference](https://docs.byatlas.io/sdk/reference).

## Send a message

`send` starts a turn and resolves with a `TurnResult`. After adding this block, run `node basic.mjs` or `bun basic.mjs`. Expect `completed` and an answer that contains `Paris`.

```ts
const outcome = await agent.send('What is the capital of France?')
console.log(outcome.status, outcome.text)
```

`outcome.status` is `completed` on a normal end. Read the other values in
[Conversations](./conversations.md#turn-outcomes). A second `send` while the turn still runs steers
that turn at its next step instead of starting a new one.

## Read the reply

Use `lastText` for the text of the last assistant message, or `history` for the whole record.

```ts
console.log(await agent.lastText())
```

## Stream the text

Subscribe to `chunk` **before** calling `send`. A text delta carries its text in `chunk.text`.

```ts
const unsubscribe = agent.on('chunk', (event) => {
  if (event.chunk.type === 'text-delta') process.stdout.write(event.chunk.text)
})
const followUp = await agent.send('Name one landmark in that city.')
unsubscribe()
console.log()
```

Watch the second answer appear without repeating the city in your prompt. The [event guide](./events.md) covers the other chunk types.

## Handle the outcome

The reply has already streamed. Check the status instead of printing the whole answer again.

```ts
if (followUp.status === 'completed') {
  console.log('Model steps:', followUp.spend?.steps)
} else if (followUp.status === 'failed') {
  console.error(followUp.message)
} else {
  console.log('Turn ended:', followUp.status, followUp.stopReason)
}
```

See [turn outcomes](./conversations.md#turn-outcomes) for all statuses and [troubleshooting](./troubleshooting.md) for errors that reject the call.

## Add a tool

Create a second agent with a simulated weather tool. The key `weather` is the name the model calls. The constant temperature makes the result easy to check.

```ts
import { tool } from 'ai'
import { z } from 'zod'

const weather = tool({
  description: 'Return the current weather for a city.',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => `${city} is 18 C`,
})

const forecaster = createAgent({
  model: anthropic('claude-opus-4-5'),
  tools: { weather },
})
const forecast = await forecaster.send('Use the weather tool for Paris.')
console.log(forecast.status, forecast.text)
```

Run the file again. The last answer should report 18 °C for Paris. See [Tools](./tools.md) for tool design and [Turn controls](./controls.md) to require approval.

---

The [SDK guides](./README.md) also cover [turn controls](./controls.md), the [Vercel AI SDK adapter](./ai-sdk.md) and [error recovery](./troubleshooting.md).

Full runnable examples: [`examples/basic.ts`](../examples/basic.ts),
[`examples/outcomes.ts`](../examples/outcomes.ts), [`examples/lanes.ts`](../examples/lanes.ts) and
[`examples/sub-agent.ts`](../examples/sub-agent.ts).
