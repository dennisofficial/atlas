import { anthropic } from '@ai-sdk/anthropic'
import { createAgent } from '@byatlas/agent-sdk'
import { bashTool, fileTools } from '@byatlas/agent-sdk/tools'

const tools = {
  ...fileTools({ root: process.cwd() }),
  ...bashTool({ cwd: process.cwd(), timeoutMs: 30_000 }),
}

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  systemPrompt: 'You are a careful engineer. Read before you change a file.',
  tools,
})

const outcome = await agent.send('List the TypeScript files under src and count them.')

console.log(outcome.status)
