# Sub-agents

A sub-agent is a separate agent that runs one task for the parent and returns its final message.
`subAgentsPlugin` is the ready-made delegate. Build your own tool when the child must share a store,
take a different prompt per call, or run beside other children.

## subAgentsPlugin

`subAgentsPlugin(options)` adds one tool, `agent_spawn`. The model sends a self-contained `brief`
and waits for the child's final message.

```ts
import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, subAgentsPlugin } from '@byatlas/agent-sdk'
import { fileTools } from '@byatlas/agent-sdk/tools'

const files = fileTools({ root: process.cwd() })
const inspectTools = Object.fromEntries(
  Object.entries(files).filter(([name]) => name === 'read' || name === 'grep' || name === 'glob'),
)

const subAgents = subAgentsPlugin({
  model: anthropic('claude-opus-4-5'),
  tools: inspectTools,
  systemPrompt: 'Inspect the repository and report findings.',
  maxSteps: 8,
})

const agent = createAgent({ model, plugins: [subAgents] })
```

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

`agent_spawn` has the `Destructive` effect, so two calls never run side by side. It forwards the
parent's abort signal to `child.interrupt()`. A child that pauses for approval, fails or stops
returns a failed tool result that names the reason, instead of text. Its history ends with the call:
the next spawn starts a fresh child on a fresh store.

[`examples/coding-agent.ts`](../examples/coding-agent.ts) wires it beside the file, shell, web,
skill and instruction plugins.

## The delegate recipe

Build a tool when the delegate needs a shared store or a different child for each call. The tool
creates a child agent, sends it a task, and returns the child's last message.

```ts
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
      model: anthropic('claude-opus-4-5'),
      store: this.store,
      threadId: `child-${args.threadId}-${args.idempotencyKey}`,
      analytics: false,
    })
    const onAbort = (): void => child.interrupt()
    args.signal.addEventListener('abort', onAbort, { once: true })
    try {
      const outcome = await child.send(args.input.task)
      if (outcome.status !== ETurnStatus.Completed) {
        return { ok: false, reason: `child stopped: ${outcome.status}` }
      }
      const text = await child.lastText()
      return { ok: true, output: text ?? null, modelText: text ?? '' }
    } finally {
      args.signal.removeEventListener('abort', onAbort)
    }
  }
}
```

The example is [`examples/sub-agent.ts`](../examples/sub-agent.ts).

## Read the child outcome

`child.send` resolves with the same `TurnResult` as any turn, so it can come back `paused`,
`failed` or `interrupted` with no text. Return `ok: false` with the status as the reason. A child
that silently returns an empty string teaches the parent model that the task finished with nothing
to say, and it will not retry.

## Share a store

Pass the same `EventStore` to the parent and the child. An in-memory store lasts only as long as you keep it. Choose `fileStore` or a runtime to resume across processes. Give each child its own `threadId`, such as one built from the tool
call's `idempotencyKey`, so two children never share a thread. Scope it with `args.threadId` when
the same tool runs in several parent threads.

With a `runtime` instead of a store, pass the same `runtime` to the child and a different
`threadId`. The child takes its own lease on its own thread, so it can run while the parent holds
its lease. `subAgentsPlugin` does neither: its child has its own in-memory store and leaves no
resumable thread.

## Propagate the interrupt

Forward the tool signal to the child. When the parent turn is interrupted, `ToolRun.signal` aborts,
and the handler calls `child.interrupt()`. Remove the listener in `finally` so a finished child
does not leak a handler. `subAgentsPlugin` does this for its child.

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
- **Approvals.** A child with a gated tool returns `paused`. `subAgentsPlugin` turns that into a
  failed tool result that names the pending call. In your own tool, answer with
  `child.respondToApproval` yourself, or give the child no approval policy.

## Fan out

A tool call is one child. Two calls in the same model step run side by side only when each one is
safe to overlap: declare `isConcurrencySafe` to return `true`, and keep `effect` at `EToolEffect.Read`,
because a `Write` or `Destructive` tool always runs alone. Each call then needs its own `threadId`,
and the handler awaits only its own child. Several child results can reach the parent in one step. The parent needs another model step to read them and write an answer.

A spawn from `subAgentsPlugin` is one child and never overlaps another, because `agent_spawn` is
`Destructive`. Fan out with your own read-only tool.
