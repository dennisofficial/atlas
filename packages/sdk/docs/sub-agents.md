# Sub-agents

The SDK has no built-in sub-agents. Build one as a tool. The tool creates a child agent, sends it a
task, and returns the child's last message.

## The delegate recipe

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
its lease.

## Propagate the interrupt

Forward the tool signal to the child. When the parent turn is interrupted, `ToolRun.signal` aborts,
and the handler calls `child.interrupt()`. Remove the listener in `finally` so a finished child
does not leak a handler.

A child can have its own model, tools, plugins, system prompt, `maxSteps` and `timeoutMs`. It is a
normal `createAgent` call. A narrower model and a low `maxSteps` keep a delegated subtask cheap.

## What a child does not share

- **Streamed output.** The child runs its own loop, so its `chunk` events are not in the parent's.
  Subscribe to `child.on('chunk', …)` and forward the text if the surface should show it.
- **Spend.** The parent's `outcome.spend` covers the parent's model calls only. Log the child's
  `outcome.spend` where you log the delegation, or sum both yourself.
- **Analytics.** A child created without `analytics: false` captures its own `sdk agent created`
  event, so a delegation-heavy agent reports one creation per subtask.
- **Approvals.** A child with a gated tool returns `paused` to the tool handler. Answer it with
  `child.respondToApproval` yourself, or give the child no approval policy.

## Fan out

A tool call is one child. Two calls in the same model step run side by side only when each one is
safe to overlap: declare `isConcurrencySafe` to return `true`, and keep `effect` at `EToolEffect.Read`,
because a `Write` or `Destructive` tool always runs alone. Each call then needs its own `threadId`,
and the handler awaits only its own child. Several child results can reach the parent in one step. The parent needs another model step to read them and write an answer.
