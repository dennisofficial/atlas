import { tool } from 'ai'
import { z } from 'zod'

import { defineEval, scriptedModel } from '../testing'

export const weatherTool = tool({
  description: 'read the weather',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => `${city}: sunny`,
})

export const passingEval = () =>
  defineEval({
    name: 'weather answer',
    createAgent: { tools: { weather: weatherTool }, analytics: false },
    model: scriptedModel([
      { toolCalls: [{ name: 'weather', input: { city: 'Brooklyn' } }] },
      { text: 'It is sunny in Brooklyn.' },
    ]),
    run: async (t) => {
      await t.send('What is the weather in Brooklyn?')
      t.succeeded()
      t.calledTool('weather', { city: 'Brooklyn' })
      t.didNotCallTool('refund')
      t.textContains('sunny')
      t.textMatches(/Brooklyn\.$/)
      t.stepsUnder(4)
    },
  })

export const failingEval = () =>
  defineEval({
    name: 'mismatched input',
    createAgent: { tools: { weather: weatherTool }, analytics: false },
    model: scriptedModel([{ toolCalls: [{ name: 'weather', input: { city: 'Paris' } }] }, 'Done.']),
    run: async (t) => {
      await t.send('What is the weather in Brooklyn?')
      t.calledTool('weather', { city: 'Brooklyn' })
    },
  })
