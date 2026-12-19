# Turn controls

An agent that classifies one ticket should return a category your application can read. An agent that edits a file might need several steps and permission to write. Set these rules on `createAgent` before the first `send`. They work with an in-memory agent too.

## Validate the final reply

Use `output` when the application will act on the answer. Give it a Zod 4 schema. The SDK adds the corresponding JSON Schema to the system prompt, then parses and validates the final reply locally. It does not require a provider’s structured output mode.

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
  if (result.status === 'completed' && result.output) {
    console.log(result.output.category)
  }
} catch (error) {
  if (!(error instanceof SdkOutputError)) throw error
  console.error('Needs review:', error.issues)
}
```

Expect `billing`. `result.text` holds the original answer; `result.output` holds the parsed value. Streamed chunks and intermediate tool results have not passed this check. Never route on a partial JSON string.

Use a schema that Zod can represent as JSON Schema and validate synchronously. A transform that cannot be represented can fail at agent creation. The parser tries the whole reply, then the first plain or JSON code fence it recognizes. A mismatch rejects the call without asking the model to repair it. Treat `error.text` and `error.issues` as private: both can include reply content.

See [Triage support tickets](./ticket-triage.md) for a complete routing decision and a fallback for invalid output.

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

At a boundary, Atlas checks steps, then cost, then `stopWhen`. The first reason wins. The predicate can run before the first step, when a step is recorded and when the last tool settles. It can see the same step count more than once. Keep it free of side effects. `elapsedMs` is time since this execution started; `costUsd` becomes `undefined` if a step lacks a price.

These are not transaction limits. A step can exceed a dollar target before Atlas sees its cost. A tool can still finish after the deadline if it ignores its abort signal. Use [approvals](#decide-which-tools-can-run) for actions that must not start without permission.

Read **both** `status` and `stopReason` (the string values of `EStopReason`). For example, `maxSteps: 1` can give you a `completed` reply with `max-steps`. If the first step called a tool instead, Atlas can record the tool result and interrupt before another model call. Check the [thread status](./durable.md#pause-stop-or-check-a-thread) before you resume.

On a resume, the step and cost counters include work since the latest recorded user message. A fresh timer starts. Raising a limit requires a new agent over the same store or runtime and `threadId`. Call `resume()` to continue, not `send()` with the same prompt.

## Read spend

`result.spend` is a `TurnCost` for this run, not a bill for the whole thread. It can be absent. Read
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
far, not the total. Use a step or time limit when pricing is unavailable.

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
