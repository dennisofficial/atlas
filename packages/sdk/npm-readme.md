# @byatlas/agent-sdk

Run the Atlas agent loop inside your own process. Give it a Vercel AI SDK model and a system
prompt, and it streams text, calls your tools, and keeps a resumable history — with no control
plane, database or daemon.

## Install

```sh
npm i @byatlas/agent-sdk ai @ai-sdk/anthropic zod
```

Set your provider key as the AI SDK provider expects. For Anthropic, set `ANTHROPIC_API_KEY`.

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

Run the file with `node --experimental-strip-types basic.ts` or `bun basic.ts`. The call resolves
when the turn ends.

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

Run with a prompt once. On restart, run without the prompt. Use Bun or Node 22.13+ for SQLite. For workers on different hosts, pass a `pg.Pool` to `postgresRuntime({ db })`. The SDK does not start workers or restore the filesystem. [Durable agents](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/durable.md) covers leases, recovery, approvals, limits, typed output and AI SDK UI streams.

## What you can do

- [Getting started](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/getting-started.md): install, first agent, stream text, read the reply.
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

Each guide has a runnable example in [examples](https://github.com/dennisofficial/atlas/tree/main/packages/sdk/examples).

## Analytics

Anonymous usage analytics are on by default; they carry no prompt, message or file content. Opt
out with `createAgent({ model, analytics: false })`, `DO_NOT_TRACK=1`, or
`ATLAS_TELEMETRY_DISABLED=1`. See [Analytics](https://github.com/dennisofficial/atlas/blob/main/packages/sdk/docs/analytics.md).

## License

See the repository: https://github.com/dennisofficial/atlas.
