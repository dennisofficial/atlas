import { anthropic } from '@ai-sdk/anthropic'
import {
  createAgent,
  fileStore,
  liveEvents,
  toUIMessageStream,
  uiMessageStreamResponse,
} from '@byatlas/agent-sdk'
import { readUIMessageStream } from 'ai'
import { z } from 'zod'

const agent = createAgent({
  model: anthropic('claude-opus-4-5'),
  store: fileStore('./threads'),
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
  void agent.send(text).catch(() => undefined)
  return uiMessageStreamResponse(running, {
    includeUserMessages: true,
    includeToolInputs: true,
  })
}

const writeText = async (source: Parameters<typeof toUIMessageStream>[0]): Promise<void> => {
  for await (const message of readUIMessageStream({ stream: toUIMessageStream(source) })) {
    for (const part of message.parts) if (part.type === 'text') process.stdout.write(part.text)
  }
  process.stdout.write('\n')
}

const stored = (await agent.snapshot?.())?.rows ?? []
if (stored.length === 0) {
  const running = liveEvents(agent)
  const reading = writeText(running)
  await agent.send('Plan three days in Rome.')
  await reading
} else {
  await writeText(stored)
}
