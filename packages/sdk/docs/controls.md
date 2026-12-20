# Turn controls

An agent that classifies one ticket should return a category your application can read. An agent that edits a file might need several steps and permission to write. Set these rules on `createAgent` before the first `send`. They work with an in-memory agent too.

## Get a typed result

A triage agent should hand your application a category, not a paragraph you parse. Set `output` to a Zod 4 schema and the turn ends with a typed `result.output`. The SDK adds a `final_answer` tool whose input is your schema, and the model calls it when the work is done.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, SdkOutputError } from '@byatlas/agent-sdk'
import { z } from 'zod'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  output: z.object({ category: z.enum(['billing', 'support']) }),
})

try {
  const result = await agent.send('Classify this ticket: I was charged twice.')
  console.log(result.status, result.output?.category)
} catch (error) {
  if (!(error instanceof SdkOutputError)) throw error
  console.error('Needs review:', error.issues)
}
```

Expect `completed billing`. The value is validated before the turn ends, so `result.output` is either your type or absent. Streamed chunks and intermediate tool results have not passed this check.

The turn ends only in two ways: a successful `final_answer` call, or a `SdkOutputError`. When the model writes a reply instead of calling the tool, or calls it with a value the schema or validator rejects, Atlas asks again with the reason. `outputRetries` sets how many times; the default is 3. Each rejected finish call spends one retry, and the turn fails with `SdkOutputError` when the budget is gone. A failed turn still emits its one `turn-end`, with status `failed` and the error's message, so a live stream ends. The error carries `error.spend`, the spend of the turn so far.

`error.issues` names the last rejection, not just the missing call: when the model called `final_answer` and the schema or `outputValidate` refused it, the issue reads `final_answer was called and rejected: …` with the reason the validator returned. Show that text to the person who has to fix the reply.

```ts
const agent = createAgent({ model, output: schema, outputRetries: 1 })
```

`outputValidate` checks a result that passed the schema against your own rules. Return a reason to send it back to the model, or nothing to accept it.

```ts
const agent = createAgent({
  model,
  output: invoiceSchema,
  outputValidate: (invoice) => (invoice.total === 0 ? 'a total of 0 is not a bill' : undefined),
})
```

The return type is `OutputRejection`: a reason, or `undefined`. The check may be async, and it is an `OutputValidator`.

The finish call is a tool call in the record. It survives a restart: a worker that recovers the thread reads the stored answer instead of calling the model again. It also never waits for approval, whatever `toolApproval` says.

The finish call is not a chat part. `restoreChat` and the [UI stream](./ui-stream.md) leave it out, so a page never draws a tool card called `final_answer`; the validated value is the assistant message's `metadata.output` instead. Streamed chunks and intermediate tool results have not passed this check, so read the result from `result.output` or from that metadata.

A tool that ends the turn stops the loop at the next step boundary. Other calls the model made in the same step still settle first.

See [Triage support tickets](./ticket-triage.md) for a complete routing decision and a fallback for an unusable result. [Test your agent](./testing.md) shows the same turn on `scriptedModel`, with no provider key.

## Bound a turn

The `ControlOptions` fields are optional. Without them Atlas sets no step, cost or time limit. A model step can request several tools, so a step limit is not a tool-call limit.

```ts
import { createAgent, type ControlState } from '@byatlas/agent-sdk'

function stopWhen({ steps, elapsedMs }: ControlState) {
  return steps >= 2 && elapsedMs >= 15_000
}

const agent = createAgent({ model, tools, maxSteps: 5, timeoutMs: 30_000, stopWhen })
const result = await agent.send('Check the last build and summarize any failures.')
console.log(result.status, result.stopReason, result.spend)
```

The predicate receives a `ControlState` with `steps`, `costUsd` and `elapsedMs`. Here `model` and `tools` are your normal [model](./models.md) and [tools](./tools.md). The predicate gives a slow turn fewer steps without stopping a fast one at step two.

| Setting      | When it applies                                                                 | `StopReason` |
| ------------ | ------------------------------------------------------------------------------- | ------------ |
| `maxSteps`   | At least this many model steps have run. Use a positive integer.                | `max-steps`  |
| `maxCostUsd` | Recorded step costs reach this amount. Use a finite, nonnegative dollar amount. | `max-cost`   |
| `stopWhen`   | Your synchronous predicate returns `true`.                                      | `stop-when`  |
| `timeoutMs`  | A timer signals cancellation. Use a nonnegative integer in milliseconds.        | `timeout`    |

At a boundary, Atlas checks steps, then cost, then `stopWhen`. The first reason wins. The predicate can run before the first step, when a step is recorded and when the last tool settles. It can see the same step count more than once. Keep it free of side effects. `elapsedMs` is time since this execution started; `costUsd` becomes `undefined` if a step lacks a price. A compaction summary is a model call, so its cost counts toward `maxCostUsd` even though it does not count as a step for `maxSteps`.

These are not transaction limits. A step can exceed a dollar target before Atlas sees its cost. A tool can still finish after the deadline if it ignores its abort signal. Use [approvals](#decide-which-tools-can-run) for actions that must not start without permission.

Read **both** `status` and `stopReason` (the string values of `EStopReason`). For example, `maxSteps: 1` can give you a `completed` reply with `max-steps`. If the first step called a tool instead, Atlas can record the tool result and interrupt before another model call. Check the [thread status](./durable.md#pause-stop-or-check-a-thread) before you resume.

On a resume, the step and cost counters include work since the latest recorded user message. A fresh timer starts. Raising a limit requires a new agent over the same store or runtime and `threadId`. Call `resume()` to continue, not `send()` with the same prompt.

## Bound one call

A whole-turn timer is the wrong tool when one slow call should not eat the turn, or when one kind of tool needs a different limit. Set a per-call timeout instead.

```ts
const agent = createAgent({
  model,
  tools,
  modelTimeoutMs: 60_000,
  toolTimeoutMs: 15_000,
  toolTimeouts: { bash: 120_000 },
})
```

`modelTimeoutMs` aborts one model call and fails the turn with `SdkModelTimeoutError`, whose `timeoutMs` names the limit and whose `spend` is the spend of the turn so far. The loop may retry the step when the provider reports a retryable failure.

`toolTimeoutMs` is the default for every tool call. `toolTimeouts` overrides it by tool name. A tool timeout aborts the call's signal; a tool that honours its signal stops, and one that ignores it still finishes, exactly as with `timeoutMs`. Tool timeouts are what the shell and search tools already read.

## Report what the agent is doing

Streaming chunks are noisy for a progress label. `onActivity` reports the phase instead: one callback when a model call starts, and one when a tool starts, with the tool name.

```ts
import { EActivityKind, createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({
  model,
  tools,
  onActivity: (activity) => {
    if (activity.kind === EActivityKind.Model) showThinking()
    else showTool(activity.tool)
  },
})
```

`AgentActivity` is `{ kind, tool? }`, and `kind` is an `EActivityKind`. The callback type is `ActivityListener`. It is a start signal, not a duration: pair it with your own spinner, and clear it when `send` resolves.

## Read spend

`result.spend` is a `TurnCost` for the whole turn, not a bill for the whole thread. It sums every run of the turn, including the runs that ask again for a typed result. It is absent only when no model call happened, as in a turn interrupted before the first step. Read
`steps` and `durationMs`, and display missing token counts or dollars as unknown, not zero. A child
agent has its own ledger.

`costUsd` is the dollars the AI Gateway charged when the model ran through the gateway, and
`source` is `ESpendSource.Gateway`. For any other model, `costUsd` is the SDK's estimate from the
model's price card, and `source` is `ESpendSource.Catalogue`. `source` holds an `ESpendSource`
value; check it before you show the number as an invoice.

```ts
const spend = result.spend
console.log('Steps:', spend?.steps ?? 'unknown')
console.log('Input:', spend?.inputTokens ?? 'unknown')
console.log('Cached input:', spend?.cacheReadTokens ?? 'unknown')
console.log('Output:', spend?.outputTokens ?? 'unknown')
console.log('USD:', spend?.costUsd ?? 'unknown', spend?.source ?? '')
```

A plain AI SDK model does not supply Atlas with a price card. A gateway model needs no card: the
gateway reports its own charge. [Implement a model port](./models.md#usage-cost-and-capabilities) to
declare prices for another provider. `maxCostUsd` needs a price on the steps it measures. If it
cannot enforce the limit, Atlas raises `SdkCostUnknownError`. Its `spentUsd` is the amount known so
far, not the total, and its `spend` is the turn cost. Use a step or time limit when pricing is unavailable.

## Decide which tools can run

`toolApproval` takes a `ToolApproval`: one decision for every tool, a callback, or a record keyed by tool name. The callback receives a `ToolApprovalRequest` with the `name`, raw `input` and `callId`. Check the input before using it in a decision. A callback can return a promise.

```ts
import { createAgent, EToolApproval, type ToolApproval } from '@byatlas/agent-sdk'
import { fileTools } from '@byatlas/agent-sdk/tools'

const policy: ToolApproval = ({ name }) => {
  if (name === 'read') return EToolApproval.Approved
  if (name === 'edit') return EToolApproval.UserApproval
  return EToolApproval.Denied
}

const editor = createAgent({
  model,
  tools: fileTools({ root: './project' }),
  toolApproval: policy,
})
```

Use the `EToolApproval` enum or the corresponding strings below. Here a read can run, an edit needs a person, and even a newly added tool is denied by default. A record like `{ edit: 'user-approval' }` would leave the other tools to their own settings.

| Policy result                    | Effect                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| `approved`                       | Dispatch without asking, even if the tool has `needsApproval`.                               |
| `denied`                         | Record a refusal without running the tool. The model can continue.                           |
| `user-approval` or `true`        | Pause for a person. `true` means **ask**, not approve.                                       |
| `false`, `undefined` or no entry | Fall back to the AI SDK tool’s `needsApproval`. Without a decision there, dispatch the tool. |

Only a pending call accepts an `ApprovalAnswer`. Match `result.callId` to its `tool-called` row in `history()` and show the person the actual action and arguments. Authorize the reviewer in your application. Pass a boolean `approved` to `respondToApproval`. Unlike the policy, **here `true` allows the call**.

The returned turn can request another approval. See [Approve a refund](./approve-refund.md) for the full loop and [Vercel AI SDK](./ai-sdk.md) for UI approval messages.
