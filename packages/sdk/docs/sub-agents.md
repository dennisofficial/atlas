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
      threadId: `child-${args.idempotencyKey}`,
    })
    const onAbort = (): void => child.interrupt()
    args.signal.addEventListener('abort', onAbort, { once: true })
    try {
      await child.send(args.input.task)
      const text = await child.lastText()
      return { ok: true, output: text ?? null, modelText: text ?? '' }
    } finally {
      args.signal.removeEventListener('abort', onAbort)
    }
  }
}
```

## Share a store

Pass the same `EventStore` to the parent and the child. The child history is then durable and
resumable like any thread. Give each child its own `threadId`, such as one built from the tool
call's `idempotencyKey`, so two children never share a thread.

## Propagate the interrupt

Forward the tool signal to the child. When the parent turn is interrupted, `ToolRun.signal` aborts,
and the handler calls `child.interrupt()`. Remove the listener in `finally` so a finished child
does not leak a handler.

A child can have its own model, tools, plugins and system prompt. It is a normal `createAgent` call.

---

Example: [`examples/sub-agent.ts`](../examples/sub-agent.ts)
