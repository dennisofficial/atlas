import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { EModelPurpose, type ModelUsage } from '@dltech/atlas-core'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent } from '../index'

const big = { inputTokens: 950, outputTokens: 50 }

const smallWindow = (script: readonly ScriptedModelStep[]) =>
  new ScriptedModel(script, undefined, undefined, 1_000)

const readTool = () => ({
  read: tool({ inputSchema: z.object({}), execute: async () => 'ok' }),
})

const withUsage = (usage: ModelUsage): ModelUsage => usage

describe('default compaction', () => {
  test('a thread over the threshold is summarized before the next step', async () => {
    const model = smallWindow([
      { calls: [{ callId: 'c1', name: 'read', input: {} }], usage: withUsage(big) },
      { text: 'the summary' },
      { text: 'after compaction' },
    ])
    const agent = createAgent({ model, tools: readTool() })

    const result = await agent.send('go')

    expect(result.status).toBe(ETurnStatus.Completed)
    expect(model.requests).toHaveLength(3)
    expect(model.requests[1]?.call?.purpose).toBe(EModelPurpose.Summary)
    const third = JSON.stringify(model.requests[2]?.assembled)
    expect(third).toContain('compacted to save context')
    expect(third).toContain('the summary')
  })

  test('a later turn still reads the stored summary', async () => {
    const model = smallWindow([
      { calls: [{ callId: 'c1', name: 'read', input: {} }], usage: withUsage(big) },
      { text: 'the summary' },
      { text: 'after compaction' },
      { text: 'a later turn' },
      { text: 'a second summary' },
      { text: 'and on' },
    ])
    const agent = createAgent({ model, tools: readTool() })
    await agent.send('go')
    await agent.send('again')

    const lastTurn = model.requests
      .filter((request) => request.call?.purpose === EModelPurpose.Turn)
      .at(-1)
    expect(JSON.stringify(lastTurn?.assembled)).toContain('the summary')
  })

  test('a threshold of one never compacts', async () => {
    const model = smallWindow([
      { calls: [{ callId: 'c1', name: 'read', input: {} }], usage: withUsage(big) },
      { text: 'after' },
    ])
    const agent = createAgent({ model, tools: readTool(), compaction: { threshold: 1 } })

    await agent.send('go')

    expect(model.requests).toHaveLength(2)
    expect(model.requests[1]?.call?.purpose).toBe(EModelPurpose.Turn)
  })

  test('false turns it off', async () => {
    const model = smallWindow([
      { calls: [{ callId: 'c1', name: 'read', input: {} }], usage: withUsage(big) },
      { text: 'after' },
    ])
    const agent = createAgent({ model, tools: readTool(), compaction: false })

    await agent.send('go')

    expect(model.requests).toHaveLength(2)
    expect(model.requests[1]?.call?.purpose).toBe(EModelPurpose.Turn)
  })

  test('a supplied relief replaces the default', async () => {
    const model = smallWindow([
      { calls: [{ callId: 'c1', name: 'read', input: {} }], usage: withUsage(big) },
      { text: 'after' },
    ])
    const agent = createAgent({
      model,
      tools: readTool(),
      contextRelief: {
        decide: () => ({ kind: 'hold' }) as never,
        relieve: async () => 'held' as never,
      },
    })

    await agent.send('go')

    expect(model.requests).toHaveLength(2)
    expect(model.requests[1]?.call?.purpose).toBe(EModelPurpose.Turn)
  })

  test('an unknown context window leaves the thread alone', async () => {
    const model = new ScriptedModel([
      {
        calls: [{ callId: 'c1', name: 'read', input: {} }],
        usage: { inputTokens: 950_000, outputTokens: 50 },
      },
      { text: 'after' },
    ])
    const agent = createAgent({ model, tools: readTool() })

    await agent.send('go')

    expect(model.requests).toHaveLength(2)
  })

  test('tool results kept beside a compaction are shortened', async () => {
    const model = new ScriptedModel(
      [
        {
          calls: [{ callId: 'c1', name: 'read', input: {} }],
          usage: { inputTokens: 95_000, outputTokens: 100 },
        },
        { text: 'the summary' },
        { text: 'after compaction' },
      ],
      undefined,
      undefined,
      100_000,
    )
    const agent = createAgent({
      model,
      tools: {
        read: tool({ inputSchema: z.object({}), execute: async () => 'z'.repeat(5_000) }),
      },
    })

    await agent.send('go')

    const last = JSON.stringify(model.requests.at(-1)?.assembled)
    expect(last).not.toContain('z'.repeat(3_000))
    expect(last).toContain('z'.repeat(1_900))
  })
})
