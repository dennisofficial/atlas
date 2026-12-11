import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { tool } from 'ai'
import { z } from 'zod'

import { createAgent } from '../index'

const echo = tool({
  description: 'echo',
  inputSchema: z.object({}),
  execute: async () => 'ok',
})

const toolStep = (callId: string): ScriptedModelStep => ({
  calls: [{ callId, name: 'echo', input: {} }],
})

describe('interrupt from an event listener', () => {
  test('a tool-result listener that calls interrupt ends the turn committed, with no further step', async () => {
    const model = new ScriptedModel([
      toolStep('c1'),
      toolStep('c2'),
      toolStep('c3'),
      { text: 'unreached' },
    ])
    const agent = createAgent({ model, tools: { echo }, analytics: false })
    const results: string[] = []

    agent.on('event', (event) => {
      if (event.event.type !== 'tool-result') return
      results.push(event.event.name)
      agent.interrupt()
    })

    const outcome = await agent.send('go')

    expect(outcome.status).toBe(ETurnStatus.Interrupted)
    expect(outcome.status === ETurnStatus.Interrupted ? outcome.committed : undefined).toBe(true)
    expect(results).toEqual(['echo'])
    expect(model.requests.length).toBe(1)

    const history = await agent.history()
    const stored = history.filter((event) => event.type === 'tool-result')
    expect(stored.map((event) => event.type)).toEqual(['tool-result'])
  })
})
