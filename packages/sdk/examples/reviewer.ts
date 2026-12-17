import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, subAgentsPlugin } from '@byatlas/agent-sdk'
import { fileTools } from '@byatlas/agent-sdk/tools'

const model = anthropic('claude-opus-4-5')
const files = fileTools({ root: process.cwd() })
const inspectTools = Object.fromEntries(
  Object.entries(files).filter(([name]) => name === 'read' || name === 'grep' || name === 'glob'),
)

const subAgents = subAgentsPlugin({
  model,
  tools: inspectTools,
  systemPrompt: 'Inspect the repository and report findings.',
  maxSteps: 8,
})

const agent = createAgent({ model, plugins: [subAgents] })
const result = await agent.send('Use agent_spawn to check the installation steps in README.md.')
console.log(result.status, result.text)
for (const event of await agent.history()) {
  if (event.type === 'tool-result' && event.name === 'agent_spawn') {
    console.log('Reviewer:', event.error?.message ?? event.output)
  }
}
