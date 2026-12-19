import { describe, expect, test } from 'bun:test'

import { createAgentUIStreamResponse, tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { EFinishReason, type ModelUsage } from '@dltech/atlas-core'

import { createAgent } from '../index'
import { SdkOutputError } from '../controls/errors'
import { EAgentStatus } from '../lifecycle'
import { asAiSdkAgent } from '../vercel'

const usage = (inputTokens: number, outputTokens: number): ModelUsage => ({
  inputTokens,
  outputTokens,
})

const answer = z.object({ answer: z.number() })

const lookupTool = (): ToolSet => ({
  lookup: tool({
    description: 'look up a number',
    inputSchema: z.object({ city: z.string() }),
    execute: async ({ city }) => ({ city, value: 18 }),
  }),
})

const askedTool = (): ToolSet => ({
  reserve: {
    ...tool({
      description: 'reserve a seat',
      inputSchema: z.object({ seat: z.string() }),
      execute: async ({ seat }) => `reserved ${seat}`,
    }),
    needsApproval: true,
  },
})

describe('an Atlas turn reported through the AI SDK result', () => {
  test('a truncated reply reports length, not stop', async () => {
    const model = new ScriptedModel([
      { text: 'a truncated sentence', finishReason: EFinishReason.Length, usage: usage(10, 2) },
    ])
    const sdk = asAiSdkAgent(createAgent({ model, analytics: false }))

    const generated = await sdk.generate({ prompt: 'finish this' })

    expect(generated.finishReason).toBe('length')
    expect(generated.text).toBe('a truncated sentence')
  })

  test('a truncated stream reports length', async () => {
    const model = new ScriptedModel([
      { text: 'a truncated sentence', finishReason: EFinishReason.Length },
    ])
    const sdk = asAiSdkAgent(createAgent({ model, analytics: false }))

    const streamed = await sdk.stream({ prompt: 'finish this' })
    await streamed.consumeStream()

    expect(await streamed.finishReason).toBe('length')
  })

  test('a single step reports its usage', async () => {
    const model = new ScriptedModel([{ text: 'a short reply', usage: usage(10, 2) }])
    const sdk = asAiSdkAgent(createAgent({ model, analytics: false }))

    const generated = await sdk.generate({ prompt: 'hi' })

    expect(generated.usage.inputTokens).toBe(10)
    expect(generated.usage.outputTokens).toBe(2)
  })

  test('a two-step turn sums the usage of both steps', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'lookup', input: { city: 'Paris' } }], usage: usage(20, 4) },
      {
        calls: [{ callId: 'c2', name: 'final_answer', input: { answer: 18 } }],
        usage: usage(30, 6),
      },
    ])
    const sdk = asAiSdkAgent(
      createAgent({ model, tools: lookupTool(), output: answer, analytics: false }),
    )

    const generated = await sdk.generate({ prompt: 'weather in Paris' })

    expect(generated.usage.inputTokens).toBe(50)
    expect(generated.usage.outputTokens).toBe(10)
    expect(generated.finishReason).toBe('stop')
  })

  test('a two-step stream still reports one outer step and the summed usage', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'lookup', input: { city: 'Paris' } }], usage: usage(20, 4) },
      {
        calls: [{ callId: 'c2', name: 'final_answer', input: { answer: 18 } }],
        usage: usage(30, 6),
      },
    ])
    const sdk = asAiSdkAgent(
      createAgent({ model, tools: lookupTool(), output: answer, analytics: false }),
    )

    const streamed = await sdk.stream({ prompt: 'weather in Paris' })
    await streamed.consumeStream()

    expect(await streamed.steps).toHaveLength(1)
    expect((await streamed.totalUsage).inputTokens).toBe(50)
    expect((await streamed.totalUsage).outputTokens).toBe(10)
  })

  test('usage nobody reported stays unknown instead of zero', async () => {
    const model = new ScriptedModel([{ text: 'no counts' }])
    const sdk = asAiSdkAgent(createAgent({ model, analytics: false }))

    const generated = await sdk.generate({ prompt: 'hi' })

    expect(generated.usage.inputTokens).toBeUndefined()
    expect(generated.usage.outputTokens).toBeUndefined()
  })

  test('a validated answer is exposed without another model call', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'final_answer', input: { answer: 18 } }] },
    ])
    const sdk = asAiSdkAgent(createAgent({ model, output: answer, analytics: false }))

    const generated = await sdk.generate({ prompt: 'hi' })
    const typed: { answer: number } = generated.atlasResult.output ?? { answer: 0 }

    expect(generated.atlasResult.output).toEqual({ answer: 18 })
    expect(typed.answer).toBe(18)
    expect(model.requests).toHaveLength(1)
  })

  test('a streamed turn settles its validated answer once the stream ends', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'final_answer', input: { answer: 18 } }] },
    ])
    const sdk = asAiSdkAgent(createAgent({ model, output: answer, analytics: false }))

    const streamed = await sdk.stream({ prompt: 'hi' })
    const first = await streamed.atlasResult
    const second = await streamed.atlasResult

    expect(first.output).toEqual({ answer: 18 })
    expect(second.output).toEqual({ answer: 18 })
    expect(first.status).toBe(ETurnStatus.Completed)
    expect(model.requests).toHaveLength(1)
  })

  test('an answer that fails its schema rejects both the stream and its result', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'final_answer', input: { answer: 'not a number' } }] },
      { text: 'I could not answer' },
    ])
    const sdk = asAiSdkAgent(
      createAgent({ model, output: answer, outputRetries: 0, analytics: false }),
    )

    const streamed = await sdk.stream({ prompt: 'hi' })
    const parts = []
    for await (const part of streamed.fullStream) parts.push(part)

    expect(parts.some((part) => part.type === 'error')).toBe(true)
    await expect(streamed.atlasResult).rejects.toBeInstanceOf(SdkOutputError)
  })

  test('a pause for approval reports stop and keeps the turn in the result', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'reserve', input: { seat: '1a' } }], usage: usage(12, 3) },
    ])
    const agent = createAgent({ model, tools: askedTool(), analytics: false })
    const sdk = asAiSdkAgent(agent, { tools: askedTool() })

    const paused = await sdk.generate({ prompt: 'reserve 1a' })

    expect(paused.finishReason).toBe('stop')
    expect(paused.content.some((part) => part.type === 'tool-approval-request')).toBe(true)
    expect(paused.usage.inputTokens).toBe(12)
    expect(paused.atlasResult.status).toBe(ETurnStatus.Paused)
    expect(await agent.status()).toMatchObject({ status: EAgentStatus.AwaitingApproval })
    expect(model.requests).toHaveLength(1)
  })

  test('an interrupted stream reports interrupted and keeps the partial turn', async () => {
    const model = new ScriptedModel([{ text: 'alpha beta gamma delta', streamMs: 400 }])
    const agent = createAgent({ model, analytics: false })
    const sdk = asAiSdkAgent(agent)
    agent.on('chunk', (event) => {
      if (event.chunk.type === 'text-delta') void agent.pause()
    })

    const streamed = await sdk.stream({ prompt: 'go' })
    await streamed.consumeStream()

    expect(await streamed.finishReason).toBe('interrupted')
    expect([ETurnStatus.Interrupted, ETurnStatus.HandoffPaused]).toContain(
      (await streamed.atlasResult).status,
    )
  })

  test('an abort before the stream is read settles the result instead of hanging', async () => {
    const model = new ScriptedModel([{ text: 'never read' }])
    const sdk = asAiSdkAgent(createAgent({ model, analytics: false }))
    const controller = new AbortController()

    const streamed = await sdk.stream({ prompt: 'go', abortSignal: controller.signal })
    controller.abort(new Error('the client went away'))

    await expect(streamed.atlasResult).rejects.toThrow('the client went away')
    expect(model.requests).toHaveLength(0)
  })

  test('the tools generic stays first for callers that name it', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'final_answer', input: { answer: 18 } }] },
    ])
    const sdk = asAiSdkAgent<ToolSet>(createAgent({ model, output: answer, analytics: false }), {
      tools: lookupTool(),
    })

    const generated = await sdk.generate({ prompt: 'hi' })

    expect(sdk.tools).toHaveProperty('lookup')
    await expect(generated.atlasResult.output).toEqual({ answer: 18 })
  })

  test('a UI stream keeps the approval request and the reply', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'reserve', input: { seat: '1a' } }] },
    ])
    const agent = createAgent({ model, tools: askedTool(), analytics: false })

    const response = await createAgentUIStreamResponse({
      agent: asAiSdkAgent(agent, { tools: askedTool() }),
      uiMessages: [{ id: 'm1', role: 'user', parts: [{ type: 'text', text: 'reserve 1a' }] }],
    })

    expect(response.status).toBe(200)
    expect(await response.text()).toContain('tool-approval-request')
  })
})
