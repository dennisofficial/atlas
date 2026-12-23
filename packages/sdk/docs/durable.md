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

Use `send(input)` for an interactive turn. For a queue, `await enqueue(input)` gives the producer a durable receipt (the inbox ID) before execution. It does **not** schedule work. Notify a worker after enqueue. Treat each enqueue as a new message. Don't enqueue again just because the previous worker died. The SDK consumes pending inputs at step boundaries, not necessarily as separate turns. To retry a delivery safely, pass an `idempotencyKey`; see [Retry a delivery safely](#retry-a-delivery-safely).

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

`agent.status()` and the built-in SQL runtimes' `runtime.status(threadId)` return an `AgentStatus`. Compare `state.status` with the strings below or the corresponding `EAgentStatus` values. They do not take a lease, consume input or run the model. A status read is not a reservation: another worker can claim the thread before you act. A store without a runtime has no cross-process lease, so use the same agent instance to observe active work, pauses and failures.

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

Both SQL factories return an `ObservableRuntime`: a runtime that also reads thread status, lists recoverable threads and reads a settled result.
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

Here `model` is your configured model. To post work from another process, connect to the same database, use the same thread ID and call `await agent.enqueue(input)`. `enqueue` needs a runtime: with a store it rejects, because there is nowhere to keep the input.

### PostgreSQL steps

1. Install the driver with `bun add pg`. For TypeScript, also run `bun add -d @types/pg`.
2. Use a database role with permission to create tables and read and write rows in the target schema. `pg.Pool` satisfies the SDK’s `PostgresPool` contract. Keep one pool per process and close it after stopping the workers.
3. Claim a thread, enqueue work or read `history()` to initialize the tables. A status check alone won’t create them. Verify the tables from your terminal:

```sh
psql "$DATABASE_URL" -c '\dt atlas_sdk_runtime_*'
```

The runtime checks out a client per transaction, not for the entire model call. Leave capacity for lease renewals. Expiry uses the database clock. Check `thread_id` and `expires_at` (Unix milliseconds) in `atlas_sdk_runtime_lease` if two workers compete for one thread.

### SQLite steps

1. Run on Bun, or Node 22.13 and later, where `node:sqlite` exists. There is nothing to install.
2. Create the parent directory. The runtime creates the database file, not its directory.

```sh
mkdir -p ./data
```

3. Open one runtime per process and keep it: `const runtime = sqliteRuntime('./data/reviews.sqlite')`.
4. Optional: if another process reads this file, use the SQLite CLI to enable write-ahead logging once. This lets a reader and writer work at the same time.

```sh
sqlite3 ./data/reviews.sqlite 'PRAGMA journal_mode=WAL'
```

5. Call `await runtime.close()` at shutdown. A later claim, enqueue or history read reopens the file.

The runtime waits up to five seconds for a lock and then fails, so keep a shared file to one writer at a time. `sqliteRuntime(':memory:')` holds the database in this process only: it cannot be another worker's durable inbox, and it suits a test.

## Lease, heartbeat and recovery

Both SQL runtimes create seven `atlas_sdk_runtime_*` tables on the first claim, enqueue, discovery scan or history read: thread, event, inbox, inbox key, lease, output and lifecycle. An existing database gains the missing tables on the next write, so idempotency, output lookups and lifecycle work without a manual migration. A thread that completed before its database had the output table has no indexed result; run it again or read the raw text. Upgrade all workers together so every worker honors stop requests. Choose a distinct `threadId` per conversation. History and tool data are stored as JSON; protect the database accordingly. The SDK does not persist your model, tool implementations or workspace.

One worker at a time owns each thread. A claim reserves the thread atomically, so a second worker gets `RuntimeBusyError` instead of sharing it. The lease lasts 15 seconds by default. Override it with `sqliteRuntime({ path, leaseMs })` or `postgresRuntime({ db, leaseMs })`; the shortest lease is 100 milliseconds. While a turn runs, the worker renews the lease every third of `leaseMs`.

Set `leaseMs` above the longest block of synchronous work in your process, because the renewal timer cannot fire while the event loop is busy. If a renewal fails the worker aborts the turn, and an expired token cannot commit a new row. A successful append marks the inbox entries it consumed in the same transaction, so a resumed turn neither repeats nor drops a queued input.

Recover a crashed worker in three steps:
1. Wait for the lease to expire. `runtime.status(threadId)` keeps saying `running` until then.
2. Open the same database and thread id with the same options and call `await agent.resume()`. The call claims the thread and continues the unfinished work.
3. Read `result.status`. `completed` is done, `paused` needs `respondToApproval`, `failed` needs its error read before another attempt, and `idle` means there was nothing left to run.

A supervisor that retries on `RuntimeBusyError` can run more than one worker against a thread, but only one holds the lease, so the others must wait or exit. A completed thread with no new input returns `idle` without another model call.

## Retry a delivery safely

A webhook can arrive twice or be retried after a lost acknowledgement. Pass an `idempotencyKey` so a repeated `enqueue` returns the first receipt instead of writing a second input.

```ts
const receipt = await agent.enqueue(text, { idempotencyKey: delivery.id })
```

The key is scoped to the thread. Repeat the same key with the same payload and you get the original queue id back, even after that input has run. Repeat it with a different payload and `enqueue` rejects with `IdempotencyConflictError`. Omit the key and every call appends a new input, exactly as before.

The built-in SQL runtimes honor keys and declare `features.idempotencyKey`. A store cannot, and a custom runtime must set `features.idempotencyKey` in its `RuntimeFeatures` to accept them; otherwise the agent rejects the key with `RuntimeCapabilityError`. The runtime receives an `EnqueueArgs` with the optional `idempotencyKey`.

The key does not make an external write idempotent. It stops a second queue entry; a tool that writes to another system still needs its own business key.

## Find unfinished work after a lost notification

A producer writes an inbox row and its notification is lost, or a worker dies before it acknowledges. `runtime.discover` lists threads that are ready for recovery: no live lease holds them and the last turn is unfinished or has a pending input. It returns a `DiscoveryPage`, so a sweeper can page through every candidate.

```ts
for (let after: string | undefined; ; ) {
  const page = await runtime.discover({ limit: 50, after })
  for (const { threadId } of page.threads) await recover(threadId)
  if (page.next === undefined) break
  after = page.next
}
```

`discover` takes a `DiscoveryQuery`: `limit` (defaults to 50, at most 500) and the `after` cursor from a previous `next`. Each `DiscoveredThread` carries its `AgentStatus`. The scan is bounded: it examines at most `limit` threads with no live lease per call and inspects each one, so a page can hold fewer results than `limit`; keep paging while `next` is set. It skips a thread that is `running`, `paused`, `awaiting-approval`, `cancelled` or finished, and it keeps a thread whose input was already consumed but whose turn did not finish. `discover` does not modify threads or take a lease. The worker must still claim each thread with `resume` and may lose the race to another worker.

A sweeper that survives a restart recovers one thread at a time, backs off when another worker owns the thread, and reads the result from the same thread instead of trusting the previous assistant text:

```ts
import { RuntimeBusyError, SdkOutputError, createAgent, postgresRuntime } from '@byatlas/agent-sdk'
import { Pool } from 'pg'

const db = new Pool({ connectionString: process.env.DATABASE_URL })
const runtime = postgresRuntime({ db })

const recover = async (threadId: string) => {
  const agent = createAgent({ runtime, threadId, model, output, maxSteps: 20 })
  const result = await agent.resume()
  if (result.status === 'completed') console.log(threadId, result.output)
  else if (result.status === 'idle') {
    console.log(threadId, await runtime.readOutput({ threadId, output }))
  } else console.warn(threadId, result.status, result.stopReason)
}

const sweep = async () => {
  let after: string | undefined
  for (;;) {
    const page = await runtime.discover({ limit: 50, after })
    for (const { threadId } of page.threads) {
      try {
        await recover(threadId)
      } catch (error) {
        if (error instanceof RuntimeBusyError) continue
        if (error instanceof SdkOutputError) console.error(threadId, 'invalid output')
        else console.error(threadId, error)
      }
    }
    if (page.next === undefined) return
    after = page.next
  }
}

await sweep()
```

Run `sweep` when the worker starts or receives a recovery notification. It keeps the cursor because a page can hold no recoverable thread even while threads after it wait. A sweep that calls `discover` without `after` reads the same first page on every pass and never reaches the rest.

`resume` returns `idle` when the thread has nothing left, so a swept thread that another worker finished costs no model call; `readOutput` then returns the result that worker stored. A `SdkOutputError` means the reply finished but did not validate against `output`, from `resume` on a fresh run or from `readOutput` on a stored one: read the raw text with `agent.lastText()` and decide, rather than treating the previous assistant text as success. `RuntimeBusyError` means a different worker owns the thread now; leave it for the next sweep.

## Read a settled result

After a restart, `resume` is not the only way to find a finished review. `runtime.readOutput` returns the validated output of the run that settled, without a model call or a lease.

```ts
import { z } from 'zod'

const Summary = z.object({ summary: z.string() })

const summary = await readWorker.readOutput({ threadId: 'pr-123', output: Summary })
console.log(summary?.summary)
```

Here `readWorker` is any runtime over the same database, such as the SQL runtime above. `readOutput` takes the `threadId`, your `output` schema and an optional `runId`.

| `runId`                 | What it returns                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| Omitted                 | The parsed output of the thread's current run, if that run settled with a validated reply. |
| A `runId` from a result | That run's output, even when a later run exists or the later run stopped before its reply. |

It returns `undefined` when the turn is pending, still running, failed validation or has no stored output. It never falls back to an older run. Pass the `runId` to read a previous success.

If a worker dies after it saves the finish call but before it records completion, `readOutput` can still validate that result once the lease expires. This recovery works only while the finish call is the last event and no new input is waiting. It does not rebuild the index for older runs.

The schema is checked again on read. A stored result that no longer matches `output` throws `SdkOutputError` with the failing fields, so an edited schema fails loudly instead of returning a different shape. The read takes no lease, consumes no input and does not create tables, and it is not an authorization check: decide in your application whether this thread's result belongs to the caller.

## Write a custom runtime

A store holds a thread log. A runtime adds the two things a store cannot express: a durable inbox, so a producer records work before any worker exists, and one writer per thread, so two workers cannot both run the same turn. Implement `AgentRuntime` when you already have a database or a service that can do both atomically. The [SDK reference](https://docs.byatlas.io/sdk/reference) lists every member and its type.

| Member                            | What it must do                                                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `claim`                           | Return a `RuntimeLease` for this worker in one atomic step, or throw `RuntimeBusyError`.                                 |
| `lease.release`                   | Release only this lease, never the lock a later worker acquired.                                                         |
| `lease.readMark` and `lease.mark` | Optional: read and save or clear a `LifecycleMark` while the lease is valid.                                             |
| `lease.append`                    | Write the events and mark the consumed inbox ids in one transaction.                                                     |
| `lease.renew`                     | Extend the reservation, or throw `RuntimeLeaseLostError`.                                                                |
| `lease.pending`                   | List unconsumed `RuntimeInput` values (id and draft), oldest first.                                                      |
| `lease.discard`                   | Mark the selected inbox entries consumed without running them.                                                           |
| `enqueue`                         | Persist one input and return its id; ids rise within a thread.                                                           |
| `features`                        | Optional: declare `idempotencyKey` and `discovery` when the runtime can keep those promises.                             |
| `discover`                        | Optional: list threads with no live lease that are ready for recovery, paging by thread id.                              |
| `load`                            | Return the thread's stored rows in order.                                                                                |
| `checkpoint`                      | Optional `RuntimeCheckpoint`: durable key/value rows beside the log, such as the cursor a durable sink has acknowledged. |
| `inspect`                         | Optional: return a `RuntimeSnapshot` with rows, lease state, pending count and lifecycle information.                    |
| `close`                           | Release whatever the runtime opened.                                                                                     |

The agent relies on these rules:
- `claim` either reserves the thread for the caller or throws. A runtime that cannot do that in one step is not ready to be an `AgentRuntime`.
- `append` receives contiguous `seq` values for one commit and must reject a row that breaks the sequence, so a stale worker cannot write over a newer one. Consume the inbox ids in the same transaction, or a resumed turn runs the input twice.
- `renew` must fail once another worker holds the lease.
- `enqueue` must return only after the input is durable. The id is the receipt you show a producer.
- Nothing schedules work. The runtime never starts a turn; your application calls `resume()`.
- `inspect` decides what `agent.status()` sees from another process. Without it the status falls back to the rows this process loaded, so a turn running elsewhere does not show as `running`.

Check a new runtime: enqueue one input and claim the thread. A concurrent claim should throw `RuntimeBusyError`. Use the first lease to append a row and consume the input, then release it. Verify `load` returns the row and the next owner sees no pending input. After takeover, the old lease must no longer be able to append.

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

Use `approved`, `denied` or `user-approval` per tool, or pass a callback that receives
`{ name, input, callId }`. A record entry may also be `true` or `false`. An explicit decision
overrides an AI SDK tool's `needsApproval`.
- `approved` runs the tool without asking; `denied` answers the model with a refusal; nothing pauses.
- `user-approval` appends an `approval-requested` event and ends the turn with `paused`, plus
  `result.callId` and `result.reason`.
- A callback decides per call, so one tool can ask only when its input reaches a threshold.

A pause is a thread state, not a lost turn. The request is in the thread log, so a new process over
the same runtime can answer it:

```ts
const pending = await agent.status()
if (pending.status === 'awaiting-approval' && pending.callId !== undefined) {
  const worker = createAgent({
    model,
    runtime,
    threadId,
    tools,
    toolApproval: { edit: 'user-approval' },
  })
  await worker.respondToApproval({
    callId: pending.callId,
    approved: false,
  })
}
```

Read the `tool-called` event for the input before you answer. Answer each outstanding call
separately; an invalid, non-boolean or stale answer rejects with `SdkApprovalError`. Authorize the
user and the thread in your application before accepting an answer, because a runtime has no
notion of who a call belongs to. `stop()` denies every pending approval and discards the inputs that
were waiting at the cancellation cutoff.

## Stop conditions and output

`output` describes the turn's result, not intermediate tool results. The SDK adds a finish tool whose input is that schema; the turn ends when a successful call settles. A turn that ends without one is asked again, up to `outputRetries` times, and then rejects with `SdkOutputError`.

`maxSteps`, `maxCostUsd` and `stopWhen({ steps, costUsd, elapsedMs })` check progress at boundaries. A step can incur cost and run tools before a limit takes effect. Use `maxCostUsd` only with models that report priced usage; missing prices raise `SdkCostUnknownError`. `timeoutMs` signals cancellation of the current execution; tools must honor the abort signal. A resume starts a new timer and reads step and cost history since the latest user prompt. A new prompt starts a new budget. To continue the same work after a budget stop, reopen the thread with a higher limit and call `resume()`. Inspect `result.status` and `result.stopReason` before using the output.

| Option       | Accepts                        | `result.stopReason` | What to do next                                        |
| ------------ | ------------------------------ | ------------------- | ------------------------------------------------------ |
| `maxSteps`   | Whole number, at least 1       | `max-steps`         | Resume with a higher limit if the work continues.      |
| `maxCostUsd` | Finite dollars, at least 0     | `max-cost`          | Read `result.spend`, then decide whether to resume.    |
| `timeoutMs`  | Whole milliseconds, at least 0 | `timeout`           | Resume for a fresh timer after the slow part is fixed. |
| `stopWhen`   | `(state) => boolean`           | `stop-when`         | Check which condition your callback matched.           |

An option outside its range throws a `RangeError` from `createAgent`. A limit can coincide with the final reply. In that case, the thread is `completed` and still has a `stopReason`. See [Turn controls](./controls.md) for an example and the order in which Atlas evaluates the controls.

## Use AI SDK UI

```ts
import { asAiSdkAgent } from '@byatlas/agent-sdk'
import { createAgentUIStreamResponse } from 'ai'

const adapter = asAiSdkAgent(agent)
return createAgentUIStreamResponse({ agent: adapter, uiMessages })
```

`asAiSdkAgent` exposes AI SDK 7 `generate` and `stream` results. Atlas owns the history and executes the tools. The adapter reads the latest user text or approval response; it does not import prior chat history. Use one agent per conversation and one active adapter request at a time. The stream is live, not a durable replay of token deltas. Read `history()` for committed events after reconnecting. The [web chatbot cookbook](./web-chat.md) mounts the adapter in a Next.js App Router route and keeps the thread in SQLite.

The [AI SDK adapter guide](./ai-sdk.md) covers the adapter itself: how UI messages map to a turn, how approvals arrive through it, and what to do when a stream disconnects.
