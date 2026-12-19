import { describe, expect, test } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
import {
  EFinishReason,
  ModelPort,
  toRunId,
  toThreadId,
  type ModelTraits,
  type ModelStepResult,
} from '@dltech/atlas-core'
import { ProductAnalytics, type ProductAnalyticsProperties } from '@dltech/atlas-observability'

import { createAgent } from '../index'
import { ESpendSource, SpendLedger, turnCostOf } from '../spend-ledger'

type Captured = { userId: string; event: string; properties?: ProductAnalyticsProperties }

class FakeAnalytics extends ProductAnalytics {
  readonly captured: Captured[] = []

  capture(args: Captured): void {
    this.captured.push(args)
  }

  async flush(): Promise<void> {}
}

const RUN = {
  runId: toRunId('run-1'),
  threadId: toThreadId('thread-1'),
  status: 'completed',
  providerId: 'p',
  modelId: 'm',
  startedAt: '2026-01-01T00:00:00.000Z',
  endedAt: '2026-01-01T00:00:01.000Z',
  durationMs: 1000,
} as const

describe('turnCostOf', () => {
  test('reports tokens when a step reported usage', () => {
    const cost = turnCostOf({
      spend: {
        ...RUN,
        steps: 2,
        inputTokens: 10,
        outputTokens: 4,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
      cost: { inputPerMillion: 2, outputPerMillion: 8 },
    })

    expect(cost).toEqual({
      steps: 2,
      durationMs: 1000,
      inputTokens: 10,
      outputTokens: 4,
      cacheReadTokens: 0,
      costUsd: (10 / 1_000_000) * 2 + (4 / 1_000_000) * 8,
      source: ESpendSource.Catalogue,
    })
  })

  test('leaves dollars out when the model declares no price', () => {
    const cost = turnCostOf({
      spend: {
        ...RUN,
        steps: 1,
        inputTokens: 10,
        outputTokens: 4,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
      cost: undefined,
    })

    expect(cost).not.toHaveProperty('costUsd')
    expect(cost.inputTokens).toBe(10)
  })

  test('omits tokens and dollars when no step reported usage', () => {
    const cost = turnCostOf({
      spend: {
        ...RUN,
        steps: 2,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
      cost: { inputPerMillion: 2, outputPerMillion: 8 },
    })

    expect(cost).toEqual({ steps: 2, durationMs: 1000 })
  })

  test('a missing spend row reports no cost', () => {
    expect(turnCostOf({ spend: undefined, cost: undefined })).toEqual({ steps: 0, durationMs: 0 })
  })

  test('a billed row reports the gateway charge as its own source', () => {
    const cost = turnCostOf({
      spend: {
        ...RUN,
        steps: 1,
        inputTokens: 10,
        outputTokens: 4,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        billedUsd: 0.0042,
      },
      cost: { inputPerMillion: 2, outputPerMillion: 8 },
    })

    expect(cost.costUsd).toBe(0.0042)
    expect(cost.source).toBe(ESpendSource.Gateway)
  })

  test('a billed row reports dollars even when it reported no usage', () => {
    const cost = turnCostOf({
      spend: {
        ...RUN,
        steps: 1,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        billedUsd: 0.0042,
      },
      cost: undefined,
    })

    expect(cost).toEqual({
      steps: 1,
      durationMs: 1000,
      costUsd: 0.0042,
      source: ESpendSource.Gateway,
    })
  })
})

describe('SpendLedger', () => {
  test('returns the row recorded for a run', async () => {
    const ledger = new SpendLedger()
    await ledger.record({
      ...RUN,
      steps: 1,
      inputTokens: 3,
      outputTokens: 2,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    })

    expect(ledger.lastForRun(toRunId('run-1'))?.inputTokens).toBe(3)
  })
})

describe('sdk turn ended and unknown usage', () => {
  test('omits the token fields when the step reports no usage', async () => {
    const sink = new FakeAnalytics()
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'done' }]),
      analytics: sink,
    })

    await agent.send('go')

    const ended = sink.captured.at(-1)
    expect(ended?.event).toBe('sdk turn ended')
    expect(ended?.properties).not.toHaveProperty('inputTokens')
    expect(ended?.properties).not.toHaveProperty('outputTokens')
  })

  test('reports the tokens a step did report', async () => {
    const sink = new FakeAnalytics()
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'done', usage: { inputTokens: 7, outputTokens: 3 } }]),
      analytics: sink,
    })

    await agent.send('go')

    const ended = sink.captured.at(-1)
    expect(ended?.properties).toMatchObject({ inputTokens: 7, outputTokens: 3 })
  })
})

class PricedModel extends ModelPort {
  readonly identity = { id: 'priced', modelId: 'priced-1' }

  override traits(): ModelTraits {
    return { cost: { inputPerMillion: 2, outputPerMillion: 8 } }
  }

  override async step(): Promise<ModelStepResult> {
    return {
      parts: [{ type: 'text', text: 'ok' }],
      toolCalls: [],
      finishReason: EFinishReason.Stop,
      usage: { inputTokens: 1_000_000, outputTokens: 500_000 },
    }
  }
}

class GatewayBilledModel extends ModelPort {
  readonly identity = { id: 'gateway', modelId: 'anthropic/claude-opus-4.5' }

  override async step(): Promise<ModelStepResult> {
    return {
      parts: [{ type: 'text', text: 'ok' }],
      toolCalls: [],
      finishReason: EFinishReason.Stop,
      usage: { inputTokens: 12, outputTokens: 3 },
      billedUsd: 0.0042,
    }
  }
}

describe('outcome.spend', () => {
  test('a ModelPort prices its tokens from traits().cost', async () => {
    const agent = createAgent({ model: new PricedModel(), analytics: false })

    const outcome = await agent.send('go')

    expect(outcome.spend).toMatchObject({
      inputTokens: 1_000_000,
      outputTokens: 500_000,
      costUsd: (1_000_000 / 1_000_000) * 2 + (500_000 / 1_000_000) * 8,
      source: ESpendSource.Catalogue,
    })
  })

  test('a gateway charge is the turn cost, even with no catalogue price', async () => {
    const agent = createAgent({ model: new GatewayBilledModel(), analytics: false })

    const outcome = await agent.send('go')

    expect(outcome.spend).toMatchObject({
      inputTokens: 12,
      outputTokens: 3,
      costUsd: 0.0042,
      source: ESpendSource.Gateway,
    })
  })

  test('an unpriced model reports tokens but no dollars', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'done', usage: { inputTokens: 7, outputTokens: 3 } }]),
      analytics: false,
    })

    const outcome = await agent.send('go')

    expect(outcome.spend).toMatchObject({ inputTokens: 7, outputTokens: 3 })
    expect(outcome.spend).not.toHaveProperty('costUsd')
  })

  test('a step with no usage reports no tokens and no dollars', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'done' }]),
      analytics: false,
    })

    const outcome = await agent.send('go')

    expect(outcome.spend?.steps).toBe(1)
    expect(outcome.spend).not.toHaveProperty('inputTokens')
    expect(outcome.spend).not.toHaveProperty('costUsd')
  })
})
