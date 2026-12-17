import { anthropic } from '@ai-sdk/anthropic'
import { codingAgentPlugin, createAgent } from '@byatlas/agent-sdk'
import { fileTools } from '@byatlas/agent-sdk/tools'

const cwd = process.cwd()
const model = anthropic('claude-opus-4-5')
const inspect = new Set(['read', 'grep', 'glob'])
const tools = Object.fromEntries(
  Object.entries(fileTools({ root: cwd })).filter(([name]) => inspect.has(name)),
)

const agent = createAgent({
  cwd,
  model,
  systemPrompt: 'Review the setup steps for a first-time contributor.',
  tools,
  plugins: [codingAgentPlugin()],
  maxSteps: 6,
})

const result = await agent.send(
  'Read README.md. Which setup step should I run first? Cite the line.',
)
console.log(result.status, result.text)
for (const event of await agent.history()) {
  if (event.type === 'tool-result') console.log(event.name, event.error?.message ?? 'ok')
}
