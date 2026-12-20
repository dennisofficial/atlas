# Run an agent on the Workflow SDK

Your durable agent needs a queue, retries and a place to keep a run that waits for a person. The [durable guide](./durable.md) makes you operate that yourself: a worker, a database and a supervisor that notices a dead process. The [Workflow SDK](https://workflow-sdk.dev) already does that part. It keeps a run in a World, re-runs a failed step and parks a run on a hook without spending compute.

This guide runs one Atlas agent inside a Workflow run. Each turn is one durable step. Each approval parks the run on a hook until a route handler answers it.

## 1. Install the Workflow SDK

```sh
bun add @byatlas/agent-sdk ai@7 workflow@5 @ai-sdk/openai-compatible zod@4
```

`workflow` is an optional peer of the SDK. The main entry point never loads it, so an app that does not use Workflow does not install it.

Add the Workflow build step to your framework. In Next.js, wrap the config so the `"use workflow"` and `"use step"` directives compile:

```ts
import { withWorkflow } from 'workflow/next'

export default withWorkflow({})
```

## 2. Build the agent inside a step

Workflow runs your workflow function without the Node.js runtime. The model, the tools and `node:fs` live in a step. Mark the factory that builds the agent with `'use step'`, and `agentWorkflow` creates it inside each turn's step.

```ts
import { createAgent, sqliteRuntime } from '@byatlas/agent-sdk'
import { agentWorkflow, startAgentWorkflow } from '@byatlas/agent-sdk/workflow'
import { anthropic } from '@ai-sdk/anthropic'
import { tool } from 'ai'
import { z } from 'zod'

const THREAD = 'review-42'
const runtime = sqliteRuntime('./reviews.sqlite')

const postReview = tool({
  description: 'Post a review comment.',
  inputSchema: z.object({ comment: z.string() }),
  needsApproval: true,
  execute: async ({ comment }) => `posted: ${comment}`,
})

const buildAgent = async () => {
  'use step'
  return createAgent({
    runtime,
    threadId: THREAD,
    model: anthropic('claude-opus-4-5'),
    tools: { postReview },
    maxSteps: 10,
  })
}
```

`buildAgent` is a `WorkflowAgentFactory`: a function that returns an `Agent`. An `Agent` cannot cross a step boundary, so the Workflow compiler replaces the factory with a reference and runs it inside the step. The agent is built where it runs.

The runtime must be durable: `sqliteRuntime` on a persistent disk, or `postgresRuntime` when several machines serve the same World. The thread id is fixed, so every step reads the same thread.

## 3. Start a run from a route handler

```ts
const { runId } = await startAgentWorkflow({
  threadId: THREAD,
  createAgent: buildAgent,
  input: 'Review this patch and post one comment.',
})
```

`startAgentWorkflow` is a thin call to `start(agentWorkflow, [options])`. Use `agentWorkflow` as the `"use workflow"` function, and `AgentWorkflowOptions` shape the arguments: `threadId`, `createAgent`, an optional `input` and `idempotencyKey`, `waitForInput` and `maxTurns`.

The result is `{ runId: string }`. Keep it: `getRun(runId)` from `workflow/api` reads the status and the return value, and `workflow inspect` lists the steps in your terminal.

## 4. Answer an approval

A turn that needs approval returns `paused` with a `callId`. `agentWorkflow` parks the run on a hook. The token is `agentApprovalToken`: the thread id and the call id, joined. No compute runs while it waits.

The run is parked, so a route handler reads the waiting call from the durable runtime, which reports `awaiting-approval` with a `callId` (see [check from a different process](./durable.md#check-from-a-different-process)). Then it answers the hook:

```ts
import { sendAgentApproval } from '@byatlas/agent-sdk/workflow'

await sendAgentApproval({ threadId: THREAD, callId: 'call-1', approved: true })
```

The next step calls `respondToApproval`, so the tool runs inside that step and its result is recorded before the workflow moves on. A denial resumes the same way with `approved: false`.

The payload is a `WorkflowApproval`. A token is a name, not a permission: check who calls your route.

## 5. Send more work to a running run

Set `waitForInput: true` to keep the run alive after a turn. When a turn completes and the thread has nothing queued, the run parks on the input hook and waits for a `WorkflowInput`. The token is `agentInputToken`: the thread id.

```ts
import { sendAgentInput } from '@byatlas/agent-sdk/workflow'

await sendAgentInput({ runtime, threadId: THREAD, input: 'Now check the tests.' })
```

A long-lived run sets `maxTurns`; the default ends a run after 1000 turns. `sendAgentInput` writes the message to the runtime inbox and then wakes the run with a bare `WorkflowInput`. The woken step reads the inbox; it does not carry the message, so a message is enqueued once. A run that is still working ignores the wake and reads the message at its next step boundary. Pass an `idempotencyKey` so a repeated delivery is a no-op; the runtime must declare `features.idempotencyKey`. Use the id your own producer gives the message: a webhook delivery id, an email id, or a fresh UUID for a command.

## 6. Know what survives a crash

Each `WorkflowTurn` in the `AgentWorkflowResult` names one step. The Workflow World keeps the result of every finished step, so a worker that dies mid-turn re-runs only the unfinished turn. Inside that turn the Atlas runtime commits at every model step, and `resume()` skips the model calls and tool results already in the record.

The step also survives a retry between the Atlas commit and the Workflow step ending. Each turn step has a job id, `runId:turnIndex`, and the runtime records it in a job ledger: the plan of the job, the thread's committed sequence when it began, and the turn result. On a retry the step reads that record:
- A recorded result is returned as is. The step does not run the turn again.
- If the process died after the thread committed but before the result was recorded, the step reads the thread and rebuilds its own turn: its status, its text, and the `callId` of a paused approval. The input the step enqueued carries the job id as its `requestId`, so the rebuild finds that turn even when a later message has committed since. A turn with no input of its own records the highest inbox id it consumed at `begin`, so its rebuild also stops at its own turn. The typed `output` and the `spend` of that turn are not rebuilt.
- If the thread did not move, the step runs the turn. The input it enqueued carries the job id as its idempotency key, so the retry does not add a second message.

The ledger needs a runtime with `jobs`, which both SQL runtimes have. Without one, a retried step runs the turn again, as before.

`runtime.jobs` is a `JobLedger`. `begin` writes a `JobRecord` — the plan, `fromSeq`, the inbox id through which a turn with no input ran, and, once it finishes, `result` — and returns the record an earlier attempt wrote. `settle` records the result. A job id that arrives with different work throws `JobConflictError`, so one id never stands for two turns.

One `AgentWorkflowResult` holds `status`, the final `text`, and every `WorkflowTurn` with its `callId`, `reason`, `message` and `spend`. `status` is the last turn's status: `completed`, `idle`, `paused`, `failed` or `cancelled`. Compare it with `ETurnStatus`.

A `failed` turn is returned, not thrown, so your route sees the same outcome the non-durable SDK reports. Throw it yourself if your Workflow run should fail.

A `parked` turn ends the run too: a tool result is arriving from outside the turn. Write it to the runtime inbox and start a new run with the same `threadId`.

## 7. Check it works

1. Start a run and read `runId`.
2. Run `workflow inspect` and open the run. You should see one step per turn and a pending hook on the approval.
3. Answer the approval with `sendAgentApproval`.
4. Stop the process while the approval waits. Restart it and answer again: the run continues from the same step.
5. Stop the worker during a turn, then start it again. The step returns the result the ledger recorded, or rebuilds the turn from the thread. The thread holds one message, not two.
6. Read `await getRun(runId).returnValue`. It is the `AgentWorkflowResult`.

### Run it without a model or a World

You can run the agent half and the hook tokens before you wire a World. Use `scriptedModel` for the factory and read the two pure token builders:

```ts
import { createAgent } from '@byatlas/agent-sdk'
import { scriptedModel } from '@byatlas/agent-sdk/testing'
import { agentApprovalToken, agentInputToken } from '@byatlas/agent-sdk/workflow'

const agent = createAgent({ model: scriptedModel(['Review posted.']), analytics: false })
const result = await agent.send('Review this patch.')
console.log(result.status, result.text)
console.log(agentApprovalToken({ threadId: 'review-42', callId: 'call-1' }))
console.log(agentInputToken('review-42'))
```

Run it with `bun agent-half.ts`. It prints `completed Review posted.`, `atlas-approval:review-42:call-1` and `atlas-input:review-42`. To run the whole workflow locally, use the Workflow SDK's `workflow dev` runner (or your framework's build step); the route handler and the World are then the only parts left to configure.

The SDK's own check compiles a fixture with the Workflow builder and asserts that `runAgentTurnStep` is registered as a step and `agentWorkflow` as a workflow. Run it after a build; it is off by default because it needs the Workflow toolchain:

```sh
bun run build && ATLAS_WORKFLOW_SMOKE=1 bun run smoke:workflow
```

## What the Workflow SDK cannot do here

- The workflow function has no Node.js runtime. Keep the model, the tools, the runtime and file access inside `createAgent`, marked `'use step'`.
- One Workflow step is one whole Atlas turn, not one model call. The Atlas record is the per-step checkpoint inside it.
- A World does not make an external write happen exactly once. A retried step can repeat a write the record had not yet committed. See [Limits](./limits.md#durability-and-scheduling).
- A run that ends leaves its thread where it was. Start a new run with the same `threadId` to continue the conversation.

See a working example: [`examples/workflow.ts`](../examples/workflow.ts).
