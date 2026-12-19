import { describe, expect, test } from 'bun:test'

import { ETurnStatus } from '@dltech/atlas-agent'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent } from '../index'
import { scriptedModel } from '../testing'

describe('outcome.text', () => {
  test('a completed turn carries the final assistant text', async () => {
    const agent = createAgent({
      model: scriptedModel(['the answer']),
      analytics: false,
    })

    const outcome = await agent.send('question')

    expect(outcome.status).toBe(ETurnStatus.Completed)
    expect(outcome.text).toBe('the answer')
  })

  test('an interrupted turn carries no text', async () => {
    const agent = createAgent({
      model: new ScriptedModel([{ text: 'x'.repeat(60), streamMs: 600 }]),
      analytics: false,
    })

    const pending = agent.send('go')
    await new Promise((resolve) => setTimeout(resolve, 30))
    agent.interrupt()
    const outcome = await pending

    expect(outcome.status).toBe(ETurnStatus.Interrupted)
    expect(outcome.text).toBeUndefined()
  })
})
