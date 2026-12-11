import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  systemPrompt: 'You are a concise assistant.',
})

const outcome = await agent.send('What is the capital of France?')

console.log(outcome.status)
console.log(await agent.lastText())
