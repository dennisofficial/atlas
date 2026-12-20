# Sub-agents

A sub-agent is a separate agent that runs one task for the parent in the background. It hands the
parent its final message as a notice, which starts a turn or joins the one already running.
`subAgentsPlugin` is the ready-made delegate. Build your own tool when the child must share a store,
take a different prompt per call, or run beside other children.

## subAgentsPlugin

`subAgentsPlugin(options)` adds one tool, `agent_spawn`. The model sends a self-contained `brief`
and gets a receipt at once: the child's agent id, its thread id and what happens next. The child
runs on its own thread while the parent's turn carries on or ends. Use `SubAgentsPluginOptions` to
decide which tools the child can use. For example, give the parent a reviewer that can read files but cannot change them.

Install the [quickstart dependencies](./getting-started.md#install), set `ANTHROPIC_API_KEY` and save the following as `reviewer.ts` in a trusted project with a README. With no key, run the same program on a scripted model: see [Testing](./testing.md).

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { ELane, createAgent, subAgentsPlugin, type Agent } from '@byatlas/agent-sdk'
import { fileTools } from '@byatlas/agent-sdk/tools'

const NOTICE_TIMEOUT_MS = 120_000

const noticeFeed = (agent: Agent) => {
  const texts: string[] = []
  const waiters: (() => void)[] = []
  agent.on('event', ({ event }) => {
    if (event.type !== 'user-said' || event.lane !== ELane.Notice) return
    texts.push(event.text)
    for (const wake of waiters.splice(0)) wake()
  })
  const next = (): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`No sub-agent answer within ${NOTICE_TIMEOUT_MS} ms`)),
        NOTICE_TIMEOUT_MS,
      )
      waiters.push(() => {
        clearTimeout(timer)
        resolve()
      })
    })
  return { texts, next }
}

const spawned = async (agent: Agent): Promise<boolean> =>
  (await agent.history()).some(
    (event) => event.type === 'tool-result' && event.name === 'agent_spawn',
  )

const model = anthropic('claude-opus-4-5')
const files = fileTools({ root: process.cwd() })
const inspectTools = Object.fromEntries(
  Object.entries(files).filter(([name]) => name === 'read' || name === 'grep' || name === 'glob'),
)

const subAgents = subAgentsPlugin({
  model,
  tools: inspectTools,
  systemPrompt: 'Inspect the repository and report findings.',
  maxSteps: 8,
})

const agent = createAgent({ model, plugins: [subAgents] })
const feed = noticeFeed(agent)

try {
  const result = await agent.send('Use agent_spawn to check the installation steps in README.md.')
  console.log(result.status, result.text)
  if (feed.texts.length === 0 && !(await spawned(agent))) {
    console.log('The agent spawned no reviewer, so there is no answer to wait for.')
  } else {
    if (feed.texts.length === 0) await feed.next()
    for (const text of feed.texts) console.log('Reviewer:', text)
  }
} finally {
  await subAgents.close()
}
```

Run `bun reviewer.ts`. The first turn ends with the spawn receipt; the reviewer's turn starts when
its answer arrives, and the loop prints every notice. If the reviewer never spawned, the program
says so instead of waiting. If your program always needs the review, call a separate agent directly
as in the [CI investigator](./ci-investigator.md).

A child inherits no tools, so pass the set it needs. Restrict the set; do not pass a write tool and
ask the child to behave. A prompt is a request, a tool is a permission.

| Option         | Use it for                                                      |
| -------------- | --------------------------------------------------------------- |
| `model`        | The child's model. Required.                                    |
| `tools`        | The tools the child can call. It inherits none of the parent's. |
| `systemPrompt` | The child's system prompt. It inherits none of the parent's.    |
| `toolApproval` | The child's approval policy. It inherits none of the parent's.  |
| `maxSteps`     | A step limit for the child.                                     |
| `timeoutMs`    | A time limit for the child.                                     |

The child starts in the parent's `cwd`, on an in-memory store, with a thread id taken from the tool
call. It gets no plugins, so give it the tools it needs; a child without `tools` can only answer
from the brief. It has no memory of the conversation, so the brief must name the goal, the scope,
the context and the checks.

`agent_spawn` is a read tool that is safe to call beside another spawn, so every `agent_spawn` in one
model step starts a child at once. The tool result is the receipt, not the answer. Its `output` holds
the ids:

```text
{ agentId: 'sub-agent-run_6f1c:s1', threadId: 'sub-agent-run_6f1c:s1' }
```

The model reads `modelText` instead, which names the child and says it runs in the background.

Endings arrive through the plugin's `deliver` seam as a notice (`lane: 'system-notice'`, from
`sub-agent`). A notice that arrives while the parent is idle starts a turn. With an in-memory store,
a notice that arrives during a turn joins that turn, so a parent that is already working sees a
finished child in its next model step instead of waiting. With a durable runtime, a mid-turn join
is never claimed: the ending waits with its group and goes into the runtime inbox when the group
ends, so the worker picks it up with the next `resume()`. A child that pauses for approval, fails or
stops reports that in its ending instead of text, and that ending arrives at once.

`subAgentsPlugin` returns a `SubAgentsPlugin`: the usual `Plugin` plus `close()`. Call it at
shutdown, in a `finally`. `close()` is terminal: it interrupts running children, refuses later
`agent_spawn` calls with an `ok: false` result, and delivers nothing after it. One plugin instance
can serve several agents; each agent keeps its own children and endings, and `close()` closes them
all.

## Grouped endings

Children spawned in the same model step are one group. A clean ending is held while a sibling in
the group still runs. When the last sibling ends, one notice carries every ending of the group, so
the parent gets one wake for a fan-out instead of one wake per child. A failure, a pause or an
interrupt is never held; it wakes the parent at once, and the group's clean endings follow in the
next notice. Spawns from different steps are different groups and wake independently.

The notice for a group of three reads:

```text
3 sub-agents finished.
sub-agent-run_21d4:call_k3BX finished: BRAVO
sub-agent-run_21d4:call_cm7j finished: CHARLIE
sub-agent-run_21d4:call_HHap finished: DELTA
```

Two groups can run at once. If one turn spawns two slow children and the next turn spawns two fast
ones, the fast group wakes the parent first with only its own endings, and the slow group wakes it
again when its last child ends.

The parent is never kept in the dark: in memory, a group whose siblings still run shows its finished
children in any turn the parent already runs, and the next turn you start carries them as a notice.
A durable runtime shows the group only when it ends.

## The delegate recipe

Build a tool when the delegate needs a shared store or a different child for each call. The custom
version below blocks its tool call on the child and returns the child's last message. That is the
right shape when the answer is part of the same step; use `subAgentsPlugin` when the parent should
keep working.

The custom version below uses the same `createAgent` and `model` as the reviewer. `EventStore` and the tool types come from the SDK. Add this block after the reviewer to define the alternative tool.

```ts
import {
  EToolEffect,
  ETurnStatus,
  SchemaTool,
  TAKES_NO_PATHS,
  type EventStore,
  type ToolOutcome,
  type ToolRun,
} from '@byatlas/agent-sdk'
import { z } from 'zod'

const taskSchema = z.object({ task: z.string() }).strict()

class DelegateTool extends SchemaTool<typeof taskSchema> {
  readonly name = 'delegate'
  readonly description = 'Run a child agent and return its last message.'
  readonly effect = EToolEffect.Read
  readonly inputSchema = taskSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(private readonly store: EventStore) {
    super()
  }

  protected override async run(args: ToolRun<typeof taskSchema>): Promise<ToolOutcome> {
    const child = createAgent({
      model,
      store: this.store,
      threadId: `child-${args.threadId}-${args.idempotencyKey}`,
      analytics: false,
    })
    const handleAbort = (): void => child.interrupt()
    args.signal.addEventListener('abort', handleAbort, { once: true })
    try {
      const outcome = await child.send(args.input.task)
      if (outcome.status !== ETurnStatus.Completed) {
        return { ok: false, reason: `child stopped: ${outcome.status}` }
      }
      const text = await child.lastText()
      return { ok: true, output: text ?? null, modelText: text ?? '' }
    } finally {
      args.signal.removeEventListener('abort', handleAbort)
    }
  }
}
```

## Read the child outcome

`child.send` resolves with the same `TurnResult` as any turn, so it can come back `paused`,
`failed` or `interrupted` with no text. Return `ok: false` with the status as the reason. A child
that silently returns an empty string teaches the parent model that the task finished with nothing
to say, and it will not retry. `subAgentsPlugin` keeps that rule for the notice: a child that
completed with no text reports that it completed without a reply.

## Share a store

Pass the same `EventStore` to the parent and the child. An in-memory store lasts only as long as you keep it. Choose `fileStore` or a runtime to resume across processes. Give each child its own `threadId`, such as one built from the tool
call's `idempotencyKey`, so two children never share a thread. Scope it with `args.threadId` when
the same tool runs in several parent threads.

With a `runtime` instead of a store, pass the same `runtime` to the child and a different
`threadId`. The child takes its own lease on its own thread, so it can run while the parent holds
its lease. `subAgentsPlugin` does neither: its child has its own in-memory store and leaves no
resumable thread.

## Propagate the interrupt

Forward the tool signal to the child when the child should stop with the call. When the parent turn
is interrupted, `ToolRun.signal` aborts, and the handler calls `child.interrupt()`. Remove the
listener in `finally` so a finished child does not leak a handler.

`subAgentsPlugin` does not forward the parent's turn signal, because its tool call returns before
the child ends. Its children keep running when the parent turn is interrupted or stopped, and they
report their endings as usual. Call `await subAgents.close()` at shutdown: it interrupts every
running child, refuses later spawns and delivers nothing after that. A child that is still running
when the process exits is lost with the process; keep the parent's work until then.

A child can have its own model, tools, plugins, system prompt, `maxSteps` and `timeoutMs`. It is a
normal `createAgent` call. A narrower model and a low `maxSteps` keep a delegated subtask cheap.

## What a child does not share

- **Streamed output.** The child runs its own loop, so its `chunk` events are not in the parent's.
  Subscribe to `child.on('chunk', …)` and forward the text if the surface should show it.
- **Spend.** The parent's `outcome.spend` covers the parent's model calls only. Log the child's
  `outcome.spend` where you log the delegation, or sum both yourself.
- **Analytics.** `subAgentsPlugin` creates its child with `analytics: false`. A child you create
  without that option captures its own `sdk agent created` event, so a delegation-heavy agent
  reports one creation per subtask.
- **Approvals.** A child with a gated tool returns `paused`. `subAgentsPlugin` turns that into an
  ending that names the pending call. In your own tool, answer with
  `child.respondToApproval` yourself, or give the child no approval policy.

## Fan out

Two `agent_spawn` calls in the same model step start two children at once, and one wake carries
both endings. Ask for the fan-out in the prompt, spawn three reviewers or split a large read across
children, and the parent reads one notice when the last one ends.

For your own tool, a call is one child. Two calls in the same model step run side by side only when
each one is safe to overlap: declare `isConcurrencySafe` to return `true`, and keep `effect` at
`EToolEffect.Read`, because a `Write` or `Destructive` tool always runs alone. Each call then needs
its own `threadId`, and a tool that awaits its child holds the step open until that child ends.

## See a working example

[Reviewer](../examples/reviewer.ts) uses the built-in plugin. [Coding agent](../examples/coding-agent.ts) combines it with other plugins. [Custom delegate](../examples/sub-agent.ts) shows the shared-store alternative.
