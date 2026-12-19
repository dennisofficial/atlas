import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent, FINAL_ANSWER_TOOL_NAME } from '../index'
import { scriptedModel } from '../testing'

const weatherTool = tool({
  description: 'read the weather',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => `${city}: sunny`,
})

describe('scriptedModel', () => {
  test('replays text and tool calls as a turn', async () => {
    const agent = createAgent({
      model: scriptedModel([
        { toolCalls: [{ name: 'weather', input: { city: 'Brooklyn' } }] },
        'It is sunny in Brooklyn.',
      ]),
      tools: { weather: weatherTool },
      analytics: false,
    })

    const turn = await agent.send('What is the weather?')

    expect(turn.status).toBe(ETurnStatus.Completed)
    expect(turn.text).toBe('It is sunny in Brooklyn.')
  })

  test('reports the usage a step scripts', async () => {
    const agent = createAgent({
      model: scriptedModel([{ text: 'hi', usage: { inputTokens: 10, outputTokens: 2 } }]),
      analytics: false,
    })

    const turn = await agent.send('hello')

    expect(turn.spend?.inputTokens).toBe(10)
    expect(turn.spend?.outputTokens).toBe(2)
    expect(turn.spend?.steps).toBe(1)
  })

  test('supports a typed output through the finish tool', async () => {
    const agent = createAgent({
      model: scriptedModel([
        { toolCalls: [{ name: FINAL_ANSWER_TOOL_NAME, input: { answer: 'Paris' } }] },
      ]),
      output: z.object({ answer: z.string() }),
      analytics: false,
    })

    const turn = await agent.send('What is the capital of France?')

    expect(turn.output).toEqual({ answer: 'Paris' })
  })

  test('fails the turn when the script runs out', async () => {
    const agent = createAgent({
      model: scriptedModel([{ toolCalls: [{ name: 'weather', input: { city: 'Paris' } }] }]),
      tools: { weather: weatherTool },
      analytics: false,
    })

    const turn = await agent.send('weather?')

    expect(turn.status).toBe(ETurnStatus.Failed)
  })

  test('surfaces a scripted error as a failed turn', async () => {
    const agent = createAgent({
      model: scriptedModel([{ error: new Error('provider down') }]),
      analytics: false,
    })

    const turn = await agent.send('hello')

    expect(turn.status).toBe(ETurnStatus.Failed)
  })

  test('streams a text step in several deltas', async () => {
    const agent = createAgent({
      model: scriptedModel([{ text: 'a streamed answer', streamMs: 40 }]),
      analytics: false,
    })
    const chunks: string[] = []
    agent.on('chunk', (event) => {
      if (event.chunk.type === 'text-delta') chunks.push(event.chunk.text)
    })

    const turn = await agent.send('hello')

    expect(turn.text).toBe('a streamed answer')
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.join('')).toBe('a streamed answer')
  })
})
