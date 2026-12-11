import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAgent } from '@byatlas/agent-sdk'

const provider = createOpenAICompatible({
  name: 'my-provider',
  baseURL: 'https://api.example.com/v1',
  apiKey: process.env.MY_API_KEY,
})

const agent = createAgent({ model: provider.chatModel('my-model') })

console.log((await agent.send('Hello from a custom provider.')).status)
