import { anthropic } from '@ai-sdk/anthropic'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  createAgent,
  inMemoryStore,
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

const store = inMemoryStore()
const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  store,
  tools: [new DelegateTool(store)],
})

console.log((await agent.send('Delegate this task: add two and two.')).status)
