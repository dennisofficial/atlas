import { anthropic } from '@ai-sdk/anthropic'
import { createAgent, redactSecrets, toUIMessageStream } from '@byatlas/agent-sdk'
import { z } from 'zod'

const token = process.env.GITHUB_TOKEN ?? ''

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  redact: redactSecrets({ values: [token] }),
  tools: {
    check: {
      description: 'Run one command and return what it printed.',
      inputSchema: z.object({ command: z.string() }),
      execute: async ({ command }) => `$ ${command}`,
    },
  },
})

await agent.send('Check whether the GitHub token still works.')

const rows = (await agent.snapshot?.())?.rows ?? []
const stream = toUIMessageStream(rows, {
  includeToolResults: true,
  redact: redactSecrets({ values: [token], placeholder: '[secret removed]' }),
})

const chunks = []
const reader = stream.getReader()
for (;;) {
  const next = await reader.read()
  if (next.done === true) break
  chunks.push(next.value)
}
process.stdout.write(`${JSON.stringify(chunks)}\n`)
