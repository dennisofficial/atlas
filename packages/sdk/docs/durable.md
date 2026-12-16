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
bun durable.ts status
bun durable.ts resume
```

The first command prints an inbox ID and exits without running the model. `status` shows `recoverable` with one pending input. When the model calls `postReview`, `resume` prints `Paused`, a call ID and the proposed comment. Inspect the comment. Run **one** of these commands with that ID:

```sh
bun durable.ts approve CALL_ID
bun durable.ts deny CALL_ID
```

Only approval prints the review. The model can request another tool call, so handle each pause separately. After the turn completes, `bun durable.ts resume` prints `idle`. For a separate review set a new `THREAD_ID`. Keep the working directory and configuration the same between commands.

## Pause, stop or check a thread

Atlas controls the same agent loop that runs in Atlas Cloud. Keep the Atlas handle when you pass `asAiSdkAgent(agent)` to Vercel AI SDK 7. Use Vercel for the provider and response stream and the Atlas handle for lifecycle operations.

```ts
const turn = agent.send('Review this patch')
const paused = await agent.pause()
console.log(paused.status)
await turn
if (paused.status === 'paused') await agent.resume()
```

Complete files: [`examples/lifecycle.ts`](../examples/lifecycle.ts) pauses, resumes and stops a turn; [`examples/lifecycle-state.ts`](../examples/lifecycle-state.ts) reads the thread status without a model.
- `await agent.pause()` suspends the active turn. An unfinished model request is abandoned and starts again on resume. A tool already executing gets to finish. The worker releases the lease before `pause()` resolves. If the turn finished first, check the returned status. With no active turn, `pause()` returns the current status.
- `await agent.stop()` requests cancellation and waits for cleanup and lease release. It denies pending approvals and discards inputs pending at the cancellation cutoff. Later messages can start new work. A bare `resume()` does not restart a cancelled turn. Cancellation does not roll back external changes. Tools must honor their abort signals.
- `agent.interrupt()` remains a synchronous signal. To know when cleanup is complete, await the original turn promise or use `await agent.stop()` instead. Do not await a stop or pause from inside a tool that the same operation must wait for.

Call `stop()` or `pause()` on the agent running the turn. They do not control a different live worker: a conflicting lease raises `RuntimeBusyError`. A worker that has acquired an otherwise unowned thread can cancel pending work with `stop()`.

### Check from a different process

```ts
import { sqliteRuntime } from '@byatlas/agent-sdk'

const runtime = sqliteRuntime('./review.sqlite')
try {
  const state = await runtime.status('review-1')
  console.log(state.status, state.pendingInputs, state.callId)
} finally {
  await runtime.close()
}
```

`agent.status()` and the built-in SQL runtimes' `runtime.status(threadId)` read a snapshot. They do not take a lease, consume input or run the model. A status read is not a reservation: another worker can claim the thread before you act. A store without a runtime has no cross-process lease, so use the same agent instance to observe active work, pauses and failures.

| `state.status`      | Meaning                                                     |
| ------------------- | ----------------------------------------------------------- |
| `idle`              | No work or previous result.                                 |
| `running`           | Work is starting locally or a worker holds a live lease.    |
| `stopping`          | Cancellation is settling.                                   |
| `paused`            | Work is suspended. Check `stopReason` for a limit.          |
| `awaiting-approval` | Answer `callId` with `respondToApproval`.                   |
| `completed`         | The last turn finished normally.                            |
| `cancelled`         | The stop is recorded.                                       |
| `failed`            | The last attempt failed. Inspect the error before retrying. |
| `recoverable`       | Work is queued or unfinished and there is no active owner.  |

A killed worker can still appear `running` until its lease expires. After expiry, an unfinished turn is `recoverable` unless a stop was recorded. If the worker died during cancellation, the next claim finishes cleanup without restarting the cancelled work. A no-op `resume()` returns `idle` but does not erase a previous terminal status.

These are thread states, not turn outcomes. An explicit pause ends the current turn with `relocation-paused`; an approval returns `paused`. Vercel sees an `interrupted` finish for a user pause or stop. Check Atlas status to decide whether to resume.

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

Both SQL runtimes create five `atlas_sdk_runtime_*` tables on first use by a writer: thread, event, inbox, lease and lifecycle. Existing four-table databases gain the lifecycle table on the next write. Upgrade all workers together so every worker honors stop requests. The database user needs create and read/write access. Choose a distinct `threadId` per conversation. History and tool data are stored as JSON; protect the database accordingly. The SDK does not persist your model, tool implementations or workspace.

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

`asAiSdkAgent` exposes AI SDK 7 `generate` and `stream` results. Atlas owns the history and executes the tools. The adapter reads the latest user text or approval response; it does not import prior chat history. Use one agent per conversation and one active adapter request at a time. The stream is live, not a durable replay of token deltas. Read `history()` for committed events after reconnecting. The [web chatbot cookbook](./web-chat.md) mounts the adapter in a Next.js App Router route and keeps the thread in SQLite.
