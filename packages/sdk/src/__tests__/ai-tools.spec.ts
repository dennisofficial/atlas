import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { EToolEffect, TOUCHES_PATHS_IT_CANNOT_NAME, type Event } from '@dltech/atlas-core'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent } from '../index'

type ToolResult = Extract<Event, { type: 'tool-result' }>

const isToolResult = (event: Event): event is ToolResult => event.type === 'tool-result'

const resultOf = (events: readonly Event[]): ToolResult | undefined => events.find(isToolResult)

describe('AI SDK tools', () => {
  test('a string result becomes the model text as is', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'echo', input: { query: 'hi' } }] },
      { text: 'done' },
    ])
    const echo = tool({
      description: 'echo the query',
      inputSchema: z.object({ query: z.string() }),
      execute: async ({ query }) => query,
    })
    const agent = createAgent({
      model,
      tools: { echo },
    })
    const results: Event[] = []
    agent.on('event', (event) => results.push(event.event))

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(resultOf(results)?.modelText).toBe('hi')
  })

  test('any other result becomes JSON', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'shape', input: { city: 'Paris' } }] },
      { text: 'done' },
    ])
    const shape = tool({
      description: 'return a number',
      inputSchema: z.object({ city: z.string() }),
      execute: async ({ city }) => city.length,
    })
    const agent = createAgent({
      model,
      tools: { shape },
    })
    const results: Event[] = []
    agent.on('event', (event) => results.push(event.event))

    await agent.send('go')

    expect(resultOf(results)?.modelText).toBe('5')
  })

  test('a thrown error becomes a failed tool result with its reason', async () => {
    const model = new ScriptedModel([
      { calls: [{ callId: 'c1', name: 'boom', input: { city: 'Paris' } }] },
      { text: 'done' },
    ])
    const boom = tool({
      description: 'throw',
      inputSchema: z.object({ city: z.string() }),
      execute: async (): Promise<string> => {
        throw new Error('kaput')
      },
    })
    const agent = createAgent({
      model,
      tools: { boom },
    })
    const results: Event[] = []
    agent.on('event', (event) => results.push(event.event))

    await agent.send('go')

    expect(resultOf(results)?.error?.message).toContain('kaput')
  })

  test('the declaration names the tool and claims the conservative effect and paths', async () => {
    const model = new ScriptedModel([{ text: 'hi' }])
    const echo = tool({
      description: 'echo the query',
      inputSchema: z.object({ query: z.string() }),
      execute: async ({ query }) => query,
    })
    const agent = createAgent({
      model,
      tools: { echo },
    })

    await agent.send('go')

    const declaration = model.requests[0]?.tools[0]
    expect(declaration?.name).toBe('echo')
    expect(declaration?.description).toBe('echo the query')
    expect(declaration?.effect).toBe(EToolEffect.Destructive)
    expect(declaration?.pathFields).toBe(TOUCHES_PATHS_IT_CANNOT_NAME)
  })

  test('a ToolDefinition array still works beside the AI SDK form', async () => {
    const model = new ScriptedModel([{ text: 'hi' }])
    const agent = createAgent({ model, tools: [] })

    expect((await agent.send('go')).status).toBe(ETurnStatus.Completed)
    expect(model.requests[0]?.tools).toEqual([])
  })
})
