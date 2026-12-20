import { createAgent } from '@byatlas/agent-sdk'
import {
  collectAgentEvents,
  defineEval,
  expectEval,
  runEval,
  scriptedModel,
} from '@byatlas/agent-sdk/testing'
import { tool } from 'ai'
import { z } from 'zod'

const weather = tool({
  description: 'Read the weather for one city.',
  inputSchema: z.object({ city: z.string() }),
  execute: async ({ city }) => `${city}: sunny, 21 C`,
})

const weatherEval = defineEval({
  name: 'answers with the weather tool',
  description: 'The agent calls the weather tool and answers from its output.',
  model: () =>
    scriptedModel([
      { toolCalls: [{ name: 'weather', input: { city: 'Brooklyn' } }] },
      { text: 'It is sunny and 21 C in Brooklyn.' },
    ]),
  judge: () => scriptedModel(['{"score": 0.9, "reason": "Names the city and the weather."}']),
  createAgent: { tools: { weather }, analytics: false },
  run: async (t) => {
    const turn = await t.send('What is the weather in Brooklyn?')

    t.succeeded()
    t.calledTool('weather', { city: 'Brooklyn' })
    t.didNotCallTool('refund')
    t.textContains('sunny')
    t.check('the turn names the city', turn.text?.includes('Brooklyn') === true)
    t.stepsUnder(4)
    await t.judge('The answer names the city and reports the weather.')
  },
})

const result = await runEval(weatherEval)
console.log(`${result.name}: ${result.passed ? 'passed' : 'failed'}`)
for (const assertion of result.assertions) {
  console.log(`  ${assertion.ok ? 'ok' : 'failed'}  ${assertion.name}`)
}

const agent = createAgent({
  model: scriptedModel(['Hello from the scripted model.']),
  analytics: false,
})
const collector = collectAgentEvents(agent)
await agent.send('Say hello.')
collector.stop()
console.log(`events: ${collector.events.map((event) => event.type).join(', ')}`)

await expectEval(weatherEval)
