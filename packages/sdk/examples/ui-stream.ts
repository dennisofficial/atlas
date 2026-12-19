import { anthropic } from '@ai-sdk/anthropic'
import {
  createAgent,
  liveEvents,
  toUIMessageStream,
  uiMessageStreamResponse,
} from '@byatlas/agent-sdk'
import { readUIMessageStream } from 'ai'
import { z } from 'zod'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  threadId: 'trip',
  tools: {
    days: {
      description: 'How many days a trip lasts.',
      inputSchema: z.object({ city: z.string() }),
      execute: async ({ city }) => `${city}: 3 days`,
    },
  },
})

export const handler = async (request: Request): Promise<Response> => {
  if (request.method === 'GET') {
    const rows = (await agent.snapshot?.())?.rows ?? []
    return uiMessageStreamResponse(rows, {
      includeToolResults: true,
      includeUserMessages: true,
    })
  }
  const { text } = (await request.json()) as { text: string }
  const running = liveEvents(agent)
  void agent.send(text)
  return uiMessageStreamResponse(running, {
    includeUserMessages: true,
    includeToolInputs: true,
  })
}

const running = liveEvents(agent)
const reading = (async () => {
  for await (const message of readUIMessageStream({ stream: toUIMessageStream(running) })) {
    for (const part of message.parts) if (part.type === 'text') process.stdout.write(part.text)
  }
})()
await agent.send('Plan three days in Rome.')
await reading
process.stdout.write('\n')
