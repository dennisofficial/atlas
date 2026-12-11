import { describe, expect, test } from 'bun:test'

import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { ProductAnalytics, type ProductAnalyticsProperties } from '@dltech/atlas-observability'
import { z } from 'zod'

import { createAgent } from '../index'

const emptySchema = z.object({}).strict()

class EchoTool extends SchemaTool<typeof emptySchema> {
  readonly name = 'echo'
  readonly description = 'echo'
  readonly effect = EToolEffect.Read
  readonly inputSchema = z.object({}).strict()
  override readonly pathFields = TAKES_NO_PATHS

  protected override async run(_args: ToolRun<typeof emptySchema>): Promise<ToolOutcome> {
    return { ok: true, output: 'echoed', modelText: 'echoed' }
  }
}

type Captured = { userId: string; event: string; properties?: ProductAnalyticsProperties }

class FakeAnalytics extends ProductAnalytics {
  readonly captured: Captured[] = []

  capture(args: Captured): void {
    this.captured.push(args)
  }

  async flush(): Promise<void> {}
}

describe('sdk analytics wiring', () => {
  test('a turn emits agent created then turn ended with the loop spend', async () => {
    const model = new ScriptedModel([
      {
        calls: [{ callId: 'c1', name: 'echo', input: {} }],
        usage: { inputTokens: 10, outputTokens: 5 },
      },
      { text: 'done', usage: { inputTokens: 10, outputTokens: 5 } },
    ])
    const sink = new FakeAnalytics()
    const agent = createAgent({ model, tools: [new EchoTool()], analytics: sink })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    const events = sink.captured.map((entry) => entry.event)
    expect(events).toEqual(['sdk agent created', 'sdk turn ended'])

    const created = sink.captured[0]?.properties ?? {}
    expect(created).toMatchObject({ toolCount: 1, storeKind: 'memory', pluginNames: [] })

    const ended = sink.captured[1]?.properties ?? {}
    expect(ended).toMatchObject({
      status: ETurnStatus.Completed,
      providerId: 'scripted',
      modelId: 'scripted-1',
      steps: 2,
      toolCalls: 1,
      inputTokens: 20,
      outputTokens: 10,
    })
  })
})
