import { describe, expect, test } from 'bun:test'

import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ModelPort,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { z } from 'zod'

import { EAgentEvent, createAgent, type EventStore } from '../index'

const taskSchema = z.object({ task: z.string() }).strict()

const childThread = (idempotencyKey: string): string => `child-${idempotencyKey}`

class DelegateTool extends SchemaTool<typeof taskSchema> {
  readonly name = 'delegate'
  readonly description = 'runs a child agent and returns its last message'
  readonly effect = EToolEffect.Read
  readonly inputSchema = taskSchema
  override readonly pathFields = TAKES_NO_PATHS

  constructor(
    private readonly childModel: () => ModelPort,
    private readonly store: EventStore,
    private readonly settled: (outcome: TurnOutcome) => void,
  ) {
    super()
  }

  protected override async run(args: ToolRun<typeof taskSchema>): Promise<ToolOutcome> {
    const child = createAgent({
      model: this.childModel(),
      store: this.store,
      threadId: childThread(args.idempotencyKey),
    })
    const onAbort = (): void => child.interrupt()
    args.signal.addEventListener('abort', onAbort, { once: true })
    try {
      const outcome = await child.send(args.input.task)
      this.settled(outcome)
      const text = await child.lastText()
      return { ok: true, output: text ?? null, modelText: text ?? '' }
    } finally {
      args.signal.removeEventListener('abort', onAbort)
    }
  }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('sub-agents', () => {
  test('a tool runs a child agent and returns its last text', async () => {
    const store = createSharedStore()
    const childModel = () => new ScriptedModel([{ text: 'child answer' }])
    const tool = new DelegateTool(childModel, store, () => undefined)
    const model = new ScriptedModel([
      { calls: [{ callId: 'd1', name: 'delegate', input: { task: 'child task' } }] },
      { text: 'parent done' },
    ])
    const agent = createAgent({ model, tools: [tool], store })
    const results: unknown[] = []
    agent.on(EAgentEvent.Event, (event) => {
      if (event.event.type === 'tool-result' && event.event.name === 'delegate')
        results.push(event.event.output)
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(results).toEqual(['child answer'])
    expect(await agent.lastText()).toBe('parent done')
  })

  test('interrupting the parent propagates to the child', async () => {
    const store = createSharedStore()
    const childModel = () => new ScriptedModel([{ text: 'x'.repeat(60), streamMs: 600 }])
    let childOutcome: TurnOutcome | undefined
    let childSettled: () => void = () => undefined
    const childDone = new Promise<void>((resolve) => {
      childSettled = resolve
    })
    const tool = new DelegateTool(childModel, store, (outcome) => {
      childOutcome = outcome
      childSettled()
    })
    const model = new ScriptedModel([
      { calls: [{ callId: 'd1', name: 'delegate', input: { task: 'long task' } }] },
    ])
    const agent = createAgent({ model, tools: [tool], store })

    const first = agent.send('go')
    await sleep(40)
    agent.interrupt()
    const outcome = await first
    await childDone

    expect(outcome.status).toBe(ETurnStatus.Interrupted)
    expect(childOutcome?.status).toBe(ETurnStatus.Interrupted)
  })
})

const createSharedStore = (): EventStore => {
  const byThread = new Map<string, unknown[]>()
  return {
    load: async (threadId) => [...(byThread.get(threadId) ?? [])],
    append: async ({ threadId, events }) => {
      byThread.set(threadId, [...(byThread.get(threadId) ?? []), ...events])
    },
  }
}
