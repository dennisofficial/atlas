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

## Pick a backend

- No options: in-memory history for a single process. `store: fileStore(dir)` saves history but has no durable inbox or exclusive writer. Do not combine `store` and `runtime`.
- `sqliteRuntime(path)` uses the built-in SQLite driver in Bun or Node 22.13+. Keep the database on persistent local disk. Create the parent directory first. A CI runner's temporary filesystem will not survive runner replacement.
- `postgresRuntime({ db })` accepts a `pg.Pool` for workers on separate machines. Install `pg` in your app. The pool belongs to the caller. Call `db.end()` at application shutdown. No database server is needed for the other backends.

Both SQL runtimes create four `atlas_sdk_runtime_*` tables on first use: thread, event, inbox and lease. The database user needs create and read/write access. Choose a distinct `threadId` per conversation. History and tool data are stored as JSON; protect the database accordingly. The SDK does not persist your model, tool implementations or workspace.

One worker at a time owns each thread. The lease lasts 15 seconds by default. Override it with `sqliteRuntime({ path, leaseMs })` or `postgresRuntime({ db, leaseMs })`. Set it above the longest expected pause of the worker's event loop. `RuntimeBusyError` means another worker holds the thread. On worker death, retry `resume()` after expiry. If renewal fails the worker aborts; an expired token cannot commit new results. A successful append marks the corresponding inbox entries consumed in the same transaction. A completed thread with no new input returns `idle` without another model call.

## What happens to unfinished tools?

The agent reuses recorded results. It can rerun a dispatched `EToolEffect.Read` tool if its result is missing. Other dispatched tools, including ordinary AI SDK tools, get an interrupted result with unknown effects instead. Reconcile the external state before repeating a write. Use the tool's idempotency key where supported. Neither storage backend promises exactly-once external effects. Atlas Cloud can reattach to commands still running in its pod. An embedded runtime has no pod to reattach to.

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
