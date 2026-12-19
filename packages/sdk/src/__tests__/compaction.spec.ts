import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { EModelPurpose, type ModelUsage } from '@dltech/atlas-core'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { ESpan } from '@dltech/atlas-observability'
import { RecordingTracer } from '@dltech/atlas-observability/testing'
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

  test('a second compaction carries the first summary forward and shows only the new one', async () => {
    const model = smallWindow([
      { calls: [{ callId: 'c1', name: 'read', input: {} }], usage: withUsage(big) },
      { text: 'the first summary' },
      { text: 'after the first compaction', usage: withUsage(big) },
      { text: 'the second summary' },
      { text: 'and on' },
    ])
    const agent = createAgent({ model, tools: readTool() })
    await agent.send('go')
    await agent.send('again')

    const summaryRequest = model.requests
      .filter((request) => request.call?.purpose === EModelPurpose.Summary)
      .at(-1)
    expect(JSON.stringify(summaryRequest?.assembled)).toContain('the first summary')

    const lastTurn = model.requests
      .filter((request) => request.call?.purpose === EModelPurpose.Turn)
      .at(-1)
    const assembled = JSON.stringify(lastTurn?.assembled)
    expect(assembled).toContain('the second summary')
    expect(assembled).not.toContain('the first summary')
  })

  test('a transcript longer than one chunk keeps every summary in the chain', async () => {
    const model = smallWindow([
      { calls: [{ callId: 'c1', name: 'read', input: {} }], usage: withUsage(big) },
      { text: 'summary one' },
      { text: 'summary two' },
      { text: 'summary three' },
      { text: 'after compaction' },
    ])
    const agent = createAgent({ model, tools: readTool() })

    await agent.send('x'.repeat(18_000))

    const summaries = model.requests.filter(
      (request) => request.call?.purpose === EModelPurpose.Summary,
    )
    expect(summaries).toHaveLength(3)
    expect(JSON.stringify(summaries[1]?.assembled)).toContain('summary one')
    expect(JSON.stringify(summaries[2]?.assembled)).toContain('summary two')

    const lastTurn = model.requests.filter(
      (request) => request.call?.purpose === EModelPurpose.Turn,
    )
    expect(JSON.stringify(lastTurn.at(-1)?.assembled)).toContain('summary three')
  })

  test('each chunked summary request keeps only the running summary and the next chunk', async () => {
    const model = smallWindow([
      { calls: [{ callId: 'c1', name: 'read', input: {} }], usage: withUsage(big) },
      { text: 'summary one' },
      { text: 'summary two' },
      { text: 'summary three' },
      { text: 'after compaction' },
    ])
    const agent = createAgent({ model, tools: readTool() })

    await agent.send('x'.repeat(18_000))

    const summaries = model.requests.filter(
      (request) => request.call?.purpose === EModelPurpose.Summary,
    )
    expect(summaries).toHaveLength(3)
    const sizes = summaries.map((request) =>
      request.assembled.messages.reduce(
        (total, entry) =>
          total +
          entry.message.content.reduce(
            (sum, part) => sum + (part.type === 'text' ? part.text.length : 0),
            0,
          ),
        0,
      ),
    )
    for (const size of sizes) expect(size).toBeLessThan(8_500)
    expect(JSON.stringify(summaries[1]?.assembled)).toContain('summary one')
    expect(JSON.stringify(summaries[2]?.assembled)).toContain('summary two')
  })

  test('the summary reads long prose in full instead of truncating it', async () => {
    const tail = 'zzzz the end of the operator message'
    const long = `${'p'.repeat(5_000)} ${tail}`
    const model = smallWindow([
      { calls: [{ callId: 'c1', name: 'read', input: {} }], usage: withUsage(big) },
      { text: 'the summary' },
      { text: 'after compaction' },
    ])
    const agent = createAgent({ model, tools: readTool() })

    await agent.send(long)

    const summaryRequest = model.requests.find(
      (request) => request.call?.purpose === EModelPurpose.Summary,
    )
    expect(JSON.stringify(summaryRequest?.assembled)).toContain(tail)
  })

  test('the summary tokens and cost land in the turn spend', async () => {
    const model = smallWindow([
      {
        calls: [{ callId: 'c1', name: 'read', input: {} }],
        usage: { inputTokens: 950, outputTokens: 50 },
      },
      { text: 'the summary', usage: { inputTokens: 300, outputTokens: 20 } },
      { text: 'after compaction', usage: { inputTokens: 100, outputTokens: 10 } },
    ])
    const agent = createAgent({ model, tools: readTool() })

    const result = await agent.send('go')

    expect(result.spend?.inputTokens).toBe(950 + 300 + 100)
    expect(result.spend?.outputTokens).toBe(50 + 20 + 10)
  })

  test('the summary call runs through the traced model', async () => {
    const trace = new RecordingTracer()
    const model = smallWindow([
      { calls: [{ callId: 'c1', name: 'read', input: {} }], usage: withUsage(big) },
      { text: 'the summary' },
      { text: 'after compaction' },
    ])
    const agent = createAgent({ model, tools: readTool(), overrides: { trace } })

    await agent.send('go')

    const purposes = trace.named(ESpan.ModelCall).map((span) => span.fields.purpose)
    expect(purposes).toContain(EModelPurpose.Summary)
  })
})
