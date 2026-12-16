# @byatlas/agent-sdk

Run Atlas's agent loop in your own process. Supply a Vercel AI SDK 7 model and tools. Atlas streams replies, runs tools and pauses for approvals. No Atlas Cloud account is required.

Start in memory, keep conversation history in a file, or use SQLite or PostgreSQL to resume unfinished work after a worker dies. [Browse the SDK guides](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/README.md).

## Install

```sh
npm i @byatlas/agent-sdk ai@7 @ai-sdk/anthropic zod@4
```

Use Bun or Node 20+. SQLite requires Bun or Node 22.13+. The examples below use Anthropic and read `ANTHROPIC_API_KEY`.

## Quick start

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { z } from 'zod'

const weather = tool({
  description: 'Return the current weather for a city.',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => `${city} is 18 C`,
})

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  systemPrompt: 'You are a concise assistant.',
  tools: { weather },
})

const outcome = await agent.send('What is the weather in Paris?')

console.log(outcome.status)
console.log(await agent.lastText())
```

Save the example as `basic.mjs` and run `node basic.mjs` or `bun basic.mjs`.

## Resume after a worker restart

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, sqliteRuntime } from '@byatlas/agent-sdk'

const runtime = sqliteRuntime('./agent.db')
const agent = createAgent({ model: anthropic('claude-opus-4-5'), runtime, threadId: 'review-123' })
try {
  if (process.argv[2]) await agent.enqueue(process.argv[2])
  console.log(await agent.resume())
} finally {
  await runtime.close()
}
```

Save this as `worker.mjs`. Run `node worker.mjs "Summarize the purpose of a lockfile"` once. Run `node worker.mjs` again without a prompt to continue unfinished work or get `idle` if the reply was already recorded. Each `enqueue` adds a new message.

Your application starts replacement workers. Reuse the same database, thread ID, tools and workspace. If another worker holds the lease, retry `resume()` after it expires. For workers on different hosts, install `pg` and pass your pool to `postgresRuntime({ db })` instead of using a local file.

Atlas does not replay a dispatched write with a missing result. A model can still request the same action again. Require approval or use an application-level idempotency key for sensitive writes.

## What you can do

- [Getting started](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/getting-started.md): install, first agent, stream text, read the reply.
- [Durable agents](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/durable.md): recover after a crash, approve tools, validate output and limit work.
- [Chat with AI SDK UI](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/durable.md#use-ai-sdk-ui): use `asAiSdkAgent` with `createAgentUIStreamResponse`.
- [Models](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/models.md): any AI SDK model, a per-step model function, a custom provider.
- [Tools](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/tools.md): write a tool, prebuilt `fileTools` and `bashTool`, deferred tools, abort.
- [Plugins](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/plugins.md): add tools, hooks and prompts; `webPlugin`.
- [Conversations](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/conversations.md): steering, interrupts, message lanes, `outcome.text`, history.
- [Events](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/events.md): every event type and its payload.
- [Storage](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/storage.md): in-memory and file stores, a custom store, resume.
- [Sub-agents](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/sub-agents.md): the delegate-tool recipe.
- [Advanced](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/advanced.md): loop overrides, context relief, working directory.
- [Analytics](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/analytics.md): what is sent and how to opt out.
- [Limits](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/limits.md): what the SDK does not do.

[Run the examples](https://github.com/dennisofficial/atlas/tree/main/packages/sdk/examples), including a [review that pauses for approval](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/examples/durable.ts).

## Analytics

Anonymous usage analytics are on by default; they carry no prompt, message or file content. Opt
out with `createAgent({ model, analytics: false })`, `DO_NOT_TRACK=1`, or
`ATLAS_TELEMETRY_DISABLED=1`. See [Analytics](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/analytics.md).

## License

See the repository: https://github.com/dennisofficial/atlas.
