import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { createAgent } from '../index'
import { EAgentStatus } from '../lifecycle'
import type { Agent } from '../types'
import { asAiSdkAgent } from '../vercel'

const low = { streamMs: 600 }

const onFirstDelta = (agent: Agent, act: () => void): void => {
  let fired = false
  agent.on('chunk', (event) => {
    if (fired || event.chunk.type !== 'text-delta') return
    fired = true
    act()
  })
}

const writeTool = (ran: () => void): ToolSet =>
  ({
    write: {
      ...tool({
        description: 'write a file',
        inputSchema: z.object({ path: z.string() }),
        execute: async ({ path }) => {
          ran()
          return `wrote ${path}`
        },
      }),
      needsApproval: true,
    },
  }) as unknown as ToolSet

describe('an Atlas agent lifecycle over the AI SDK surface', () => {
  test('a pause during an AI SDK stream ends interrupted and resume continues', async () => {
    const model = new ScriptedModel([{ text: 'alpha beta gamma delta', ...low }, { text: 'kept' }])
    const agent = createAgent({ model, analytics: false })
    const sdk = asAiSdkAgent(agent)
    onFirstDelta(agent, () => void agent.pause())

    const paused = await sdk.stream({ prompt: 'go' })
    let text = ''
    for await (const part of paused.fullStream) if (part.type === 'text-delta') text += part.text
    expect(text.length).toBeGreaterThan(0)
    expect(await paused.finishReason).toBe('interrupted')
    expect(model.requests).toHaveLength(1)
    expect(await agent.status()).toMatchObject({ status: EAgentStatus.Paused })

    const resumed = await agent.resume()
    expect(resumed.status).toBe(ETurnStatus.Completed)
    expect(resumed.text).toBe('kept')
    expect(model.requests).toHaveLength(2)
  })

  test('a pause during generate ends interrupted without another model call', async () => {
    const model = new ScriptedModel([{ text: 'alpha beta gamma delta', ...low }, { text: 'next' }])
    const agent = createAgent({ model, analytics: false })
    const sdk = asAiSdkAgent(agent)
    onFirstDelta(agent, () => void agent.pause())

    const paused = await sdk.generate({ prompt: 'go' })
    expect(paused.finishReason).toBe('interrupted')
    expect(model.requests).toHaveLength(1)
    expect(await agent.status()).toMatchObject({ status: EAgentStatus.Paused })
  })

  test('an explicit stop ends the running turn interrupted and cancelled', async () => {
    const model = new ScriptedModel([{ text: 'alpha beta gamma delta', ...low }])
    const agent = createAgent({ model, analytics: false })
    const sdk = asAiSdkAgent(agent)
    onFirstDelta(agent, () => void agent.stop())

    const stopped = await sdk.stream({ prompt: 'go' })
    for await (const part of stopped.fullStream) void part

    expect(await stopped.finishReason).toBe('interrupted')
    expect(await agent.status()).toMatchObject({ status: EAgentStatus.Cancelled })
    expect(model.requests).toHaveLength(1)
  })

  test('an approval reports awaiting-approval, not paused, with its call id', async () => {
    const ran: string[] = []
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'write', input: { path: 'a.txt' } }] },
    ])
    const agent = createAgent({ model, tools: writeTool(() => ran.push('c1')), analytics: false })
    const sdk = asAiSdkAgent(agent)

    const paused = await sdk.generate({ prompt: 'write a.txt' })
    expect(paused.finishReason).toBe('stop')
    expect(paused.content.some((part) => part.type === 'tool-approval-request')).toBe(true)
    expect(ran).toEqual([])
    expect(await agent.status()).toEqual({
      status: EAgentStatus.AwaitingApproval,
      pendingInputs: 0,
      callId: 'c1',
    })
    expect(model.requests).toHaveLength(1)
  })

  test('status is read-only and spends no model call', async () => {
    const model = new ScriptedModel([{ text: 'one' }])
    const agent = createAgent({ model, analytics: false })
    const sdk = asAiSdkAgent(agent)

    await sdk.generate({ prompt: 'go' })
    expect(await agent.status()).toMatchObject({ status: EAgentStatus.Completed })
    expect(await agent.status()).toMatchObject({ status: EAgentStatus.Completed })
    expect(model.requests).toHaveLength(1)
  })
})
