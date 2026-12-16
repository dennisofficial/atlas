import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAgent } from '@byatlas/agent-sdk'

const provider = createOpenAICompatible({
  name: 'my-provider',
  baseURL: 'https://api.example.com/v1',
  apiKey: process.env.MY_API_KEY,
  includeUsage: true,
})

const agent = createAgent({ model: provider.chatModel('my-model') })

const outcome = await agent.send('Hello from a custom provider.')

console.log(outcome.status, outcome.spend?.inputTokens, outcome.spend?.outputTokens)
