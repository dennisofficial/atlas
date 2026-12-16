import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { asAiSdkAgent, createAgent } from '@byatlas/agent-sdk'
import { tool } from 'ai'
import { z } from 'zod'

const provider = createOpenAICompatible({
  name: 'local',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
  includeUsage: true,
})
const tools = {
  reserve: tool({
    description: 'Simulate a train reservation. No tickets are purchased.',
    inputSchema: z.object({ destination: z.string() }),
    execute: async ({ destination }) => `Demo reservation for ${destination}`,
  }),
}
const agent = createAgent({
  model: provider.chatModel(process.env.MODEL_ID ?? 'qwen3'),
  tools,
  toolApproval: { reserve: 'user-approval' },
  systemPrompt: 'Use reserve for the requested city. Report the result in one sentence.',
})
const adapter = asAiSdkAgent(agent, { id: 'planner', tools })
const proposal = await adapter.generate({ prompt: 'Reserve a train to Rome.' })
const request = proposal.content.find((part) => part.type === 'tool-approval-request')
if (!request) throw new Error('The model did not request a reservation.')
console.log('Proposed:', request.toolCall.toolName, request.toolCall.input)
console.log('Input tokens:', proposal.usage.inputTokens ?? 'unreported')

const reply = await adapter.stream({
  messages: [
    {
      role: 'tool',
      content: [
        {
          type: 'tool-approval-response',
          approvalId: request.approvalId,
          approved: process.argv.includes('--approve'),
          providerExecuted: true,
        },
      ],
    },
  ],
})
for await (const part of reply.fullStream) {
  if (part.type === 'error') throw part.error
  if (part.type === 'text-delta') process.stdout.write(part.text)
}
console.log('\nThread:', (await agent.status()).status)
