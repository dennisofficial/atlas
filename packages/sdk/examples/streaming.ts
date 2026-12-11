import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({ model: anthropic('claude-opus-4-5') })

agent.on('chunk', (event) => {
  if (event.chunk.type === 'text-delta') process.stdout.write(event.chunk.text)
})

const outcome = await agent.send('Count from one to five.')

console.log('\n', outcome.status)
