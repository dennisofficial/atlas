# Run a durable agent

The SDK runs the Atlas loop in your process. Your application starts a replacement worker after a crash. The worker opens the same database and `threadId` with the same model, tools, plugins and workspace, then calls `resume()` without a prompt. It does not need the Atlas API or daemon.

```ts
import { createAgent, sqliteRuntime } from '@byatlas/agent-sdk'
import { anthropic } from '@ai-sdk/anthropic'
import { z } from 'zod'

const runtime = sqliteRuntime('./reviews.sqlite')
const agent = createAgent({
  runtime,
  threadId: 'pr-123',
  model: anthropic('claude-opus-4-5'),
  output: z.object({ summary: z.string() }),
  maxSteps: 20,
  timeoutMs: 120_000,
})

try {
  const patch = process.argv[2]
  if (patch) await agent.enqueue(`Review this change: ${patch}`)
  const result = await agent.resume()
  if (result.status === 'completed') console.log(result.output?.summary)
  else console.log(result.status, result.stopReason)
} finally {
  await runtime.close()
}
```

Use `send(input)` for an interactive turn. For a queue, `await enqueue(input)` gives the producer a durable receipt (the inbox ID) before execution. It does **not** schedule work. Notify a worker after enqueue. Treat each enqueue as a new message. Don't enqueue again just because the previous worker died. The SDK consumes pending inputs at step boundaries, not necessarily as separate turns.

## Try a review across processes

Copy [`examples/durable.ts`](../examples/durable.ts) to an empty directory. Use an OpenAI-compatible chat endpoint that supports tool calls. Set `MODEL_BASE_URL` (including `/v1`), `MODEL_ID` and, if required, `MODEL_API_KEY`. The example prints a review to your terminal. It does not publish to GitHub.

```sh
bun add @byatlas/agent-sdk ai@7 @ai-sdk/openai-compatible zod@4
bun durable.ts enqueue 'Review const remaining = (total, spent) => total + spent. Expected remaining(50, 12) to be 38. Call postReview with the fix.'
bun durable.ts resume
```

The first process prints an inbox ID and exits without running the model. When the model calls `postReview`, the second prints `Paused`, a call ID and the proposed comment. Inspect the comment. Run **one** of these commands with that ID:

```sh
bun durable.ts approve CALL_ID
bun durable.ts deny CALL_ID
```

Only approval prints the review. The model can request another tool call, so handle each pause separately. After the turn completes, `bun durable.ts resume` prints `idle`. For a separate review set a new `THREAD_ID`. Keep the working directory and configuration the same between commands.

## Pick a backend

- No options: in-memory history for a single process. `store: fileStore(dir)` saves history but has no durable inbox or exclusive writer. Do not combine `store` and `runtime`.
- `sqliteRuntime(path)` uses the built-in SQLite driver in Bun or Node 22.13+. Keep the database on persistent local disk. Create the parent directory first. A CI runner's temporary filesystem will not survive runner replacement.
- `postgresRuntime({ db })` accepts a `pg.Pool` for workers on separate machines. Install `pg` in your app. The pool belongs to the caller. Call `db.end()` at application shutdown. No database server is needed for the other backends.

```ts
import { createAgent, postgresRuntime } from '@byatlas/agent-sdk'
import { Pool } from 'pg'

const db = new Pool({ connectionString: process.env.DATABASE_URL })
const runtime = postgresRuntime({ db })
try {
  const worker = createAgent({ model, runtime, threadId: 'pr-123' })
  console.log(await worker.resume())
} finally {
  await runtime.close()
  await db.end()
}
```

Here `model` is your configured model. To post work from another process, connect to the same database, use the same thread ID and call `await agent.enqueue(input)`.

Both SQL runtimes create four `atlas_sdk_runtime_*` tables on first use: thread, event, inbox and lease. The database user needs create and read/write access. Choose a distinct `threadId` per conversation. History and tool data are stored as JSON; protect the database accordingly. The SDK does not persist your model, tool implementations or workspace.

One worker at a time owns each thread. The lease lasts 15 seconds by default. Override it with `sqliteRuntime({ path, leaseMs })` or `postgresRuntime({ db, leaseMs })`. Set it above the longest expected pause of the worker's event loop. `RuntimeBusyError` means another worker holds the thread. On worker death, retry `resume()` after expiry. If renewal fails the worker aborts; an expired token cannot commit new results. A successful append marks the corresponding inbox entries consumed in the same transaction. A completed thread with no new input returns `idle` without another model call.

## What happens to unfinished tools?

The agent reuses recorded results. It can rerun a dispatched `EToolEffect.Read` tool if its result is missing. For other dispatched tools, including ordinary AI SDK tools, recovery appends an interrupted `tool-result` instead of replaying the call. Atlas Cloud can reattach to commands still running in its pod. An embedded runtime has no pod to reattach to.

**A new call can still repeat the action.** For example, a worker can commit an edit and die before it saves the result. On resume the model sees an unknown outcome and may ask to make the same edit with a new call ID. Check the file before approving it again. For unattended writes, give the destination a stable key for the business action, not just the tool call ID. Neither runtime guarantees exactly-once external effects.

## Ask before a tool runs

```ts
const agent = createAgent({
  model,
  runtime,
  threadId,
  tools,
  toolApproval: { edit: 'user-approval' },
})
const result = await agent.send('Update the version')
if (result.status === 'paused') {
  const approved = await askHuman(result.reason)
  await agent.respondToApproval({ callId: result.callId, approved })
}
```

Use `approved`, `denied` or `user-approval` per tool, or pass a callback that receives `{ name, input, callId }`. An explicit decision overrides an AI SDK tool's `needsApproval`. A pending approval survives reopening the thread. Read the `tool-called` event for the input. Answer each outstanding call separately; an invalid or stale answer rejects with `SdkApprovalError`. Authorize the user and thread in your application before accepting an answer.

## Stop conditions and output

`output` describes the final reply, not intermediate tool results. The SDK includes the JSON schema in the prompt and validates the reply with Zod. Invalid JSON or a schema mismatch rejects with `SdkOutputError`. No repair model call is made.

`maxSteps`, `maxCostUsd` and `stopWhen({ steps, costUsd, elapsedMs })` check progress at boundaries. A step can incur cost and run tools before a limit takes effect. Use `maxCostUsd` only with models that report priced usage; missing prices raise `SdkCostUnknownError`. `timeoutMs` signals cancellation of the current execution; tools must honor the abort signal. A resume starts a new timer and reads step and cost history since the latest user prompt. A new prompt starts a new budget. To continue the same work after a budget stop, reopen the thread with a higher limit and call `resume()`. Inspect `result.status` and `result.stopReason` before using the output.

## Use AI SDK UI

```ts
import { asAiSdkAgent } from '@byatlas/agent-sdk'
import { createAgentUIStreamResponse } from 'ai'

const adapter = asAiSdkAgent(agent)
return createAgentUIStreamResponse({ agent: adapter, uiMessages })
```

`asAiSdkAgent` exposes AI SDK 7 `generate` and `stream` results. Atlas owns the history and executes the tools. The adapter reads the latest user text or approval response; it does not import prior chat history. Use one agent per conversation and one active adapter request at a time. The stream is live, not a durable replay of token deltas. Read `history()` for committed events after reconnecting.
