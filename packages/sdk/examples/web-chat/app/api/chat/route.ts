import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { asAiSdkAgent, createAgent, sqliteRuntime } from '@byatlas/agent-sdk'
import { createAgentUIStreamResponse } from 'ai'
import { z } from 'zod'

const provider = createOpenAICompatible({
  name: 'local',
  baseURL: process.env.MODEL_BASE_URL ?? 'http://127.0.0.1:8080/v1',
  apiKey: process.env.MODEL_API_KEY,
})
const model = provider.chatModel(process.env.MODEL_ID ?? 'qwen3')
const database = sqliteRuntime('./chat.sqlite')

function planner(threadId: string) {
  return createAgent({
    model,
    runtime: database,
    threadId,
    systemPrompt: [
      'Plan short trips. Keep the destination from earlier messages.',
      'Output only the itinerary, one short line per day. No XML tags or introduction.',
      'Start with Day 1: followed by the city and one activity.',
    ].join('\n'),
  })
}

const textPart = z.object({ type: z.literal('text'), text: z.string().trim().min(1).max(4000) })
const chatRequest = z.object({
  id: z.string().regex(/^[\w-]{1,64}$/),
  message: z.object({
    id: z.string().min(1).max(64),
    role: z.literal('user'),
    parts: z.tuple([textPart]),
  }),
})

export async function POST(request: Request) {
  const body = chatRequest.safeParse(await request.json().catch(() => null))
  if (!body.success) return new Response('Expected one text message.', { status: 400 })

  const { id, message } = body.data
  const agent = planner(id)
  return createAgentUIStreamResponse({
    agent: asAiSdkAgent(agent),
    uiMessages: [message],
    abortSignal: request.signal,
    sendReasoning: false,
  })
}
