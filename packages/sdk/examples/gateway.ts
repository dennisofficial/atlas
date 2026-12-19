import { createAgent } from '@byatlas/agent-sdk'

const agent = createAgent({
  model: 'anthropic/claude-opus-4.5',
  providerOptions: {
    gateway: {
      user: 'user-42',
      tags: ['support', 'triage'],
    },
  },
})

const result = await agent.send('Find the oldest open ticket.')
console.log(result.text, result.spend?.costUsd)
