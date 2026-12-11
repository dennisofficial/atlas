import { anthropic } from '@ai-sdk/anthropic'
import { openai } from '@ai-sdk/openai'
import { createAgent, type ModelAnswer } from '@byatlas/agent-sdk'

let preferFast = true

const pick = (): ModelAnswer => (preferFast ? openai('gpt-5-mini') : anthropic('claude-opus-4-5'))

const agent = createAgent({ model: pick })

await agent.send('Say hello with the fast model.')
preferFast = false
await agent.send('Now answer with the other model.')
