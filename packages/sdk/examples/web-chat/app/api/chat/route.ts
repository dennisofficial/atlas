import { asAiSdkAgent, restoreChat } from '@byatlas/agent-sdk'
import { createAgentUIStreamResponse } from 'ai'
import { z } from 'zod'

import { beginTurn, chatTools, ownerTurn, planner, settleTurn } from '../agents'

const chatId = z.string().regex(/^[\w-]{1,64}$/)
const textPart = z.object({ type: z.literal('text'), text: z.string().trim().min(1).max(4000) })
const toolPart = z.object({
  type: z.string().regex(/^(dynamic-tool|tool-[\w-]+)$/),
  toolCallId: z.string().min(1).max(128),
  toolName: z.string().min(1).max(64).optional(),
  state: z.literal('approval-responded'),
  input: z.record(z.string(), z.unknown()).optional(),
  approval: z.object({ id: z.string().min(1).max(128), approved: z.boolean() }),
})

const chatRequest = z.object({
  id: chatId,
  message: z.object({
    id: z.string().min(1).max(128),
    role: z.enum(['user', 'assistant']),
    parts: z.array(z.unknown()).min(1).max(32),
  }),
})

type ChatPart = z.infer<typeof textPart> | z.infer<typeof toolPart>
type ChatMessage = { id: string; role: 'user' | 'assistant'; parts: ChatPart[] }

const drain = async (args: {
  stream: ReadableStream<string>
  settle: () => void
}): Promise<void> => {
  try {
    await args.stream.pipeTo(new WritableStream())
  } finally {
    args.settle()
  }
}

const acceptedPart = (part: unknown): ChatPart | undefined => {
  const tool = toolPart.safeParse(part)
  if (tool.success) return tool.data
  const text = textPart.safeParse(part)
  return text.success ? text.data : undefined
}

const normalize = (message: z.infer<typeof chatRequest>['message']): ChatMessage | undefined => {
  const parts = message.parts.flatMap((part) => {
    const accepted = acceptedPart(part)
    return accepted === undefined ? [] : [accepted]
  })
  if (parts.length === 0) return undefined
  if (parts.filter((part) => part.type !== 'text').length > 1) return undefined
  return { id: message.id, role: message.role, parts }
}

export async function POST(request: Request) {
  const parsed = chatRequest.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return new Response('Expected a chat id and one message.', { status: 400 })

  const message = normalize(parsed.data.message)
  if (message === undefined) {
    return new Response('Expected one answer, or text with no tool answer.', { status: 400 })
  }

  const turn = beginTurn(parsed.data.id)
  if (turn === undefined) return new Response('This chat is already running.', { status: 409 })

  try {
    return await createAgentUIStreamResponse({
      agent: asAiSdkAgent(turn.agent, { tools: chatTools }),
      uiMessages: [message],
      sendReasoning: false,
      abortSignal: turn.controller.signal,
      onEnd: () => settleTurn({ threadId: parsed.data.id, turn }),
      consumeSseStream: ({ stream }) =>
        drain({ stream, settle: () => settleTurn({ threadId: parsed.data.id, turn }) }),
    })
  } catch {
    settleTurn({ threadId: parsed.data.id, turn })
    return new Response('Expected a valid chat message.', { status: 400 })
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const parsed = chatId.safeParse(params.get('id') ?? '')
  if (!parsed.success) return new Response('Expected a chat id.', { status: 400 })

  if (params.get('wait') === '1') {
    const turn = ownerTurn(parsed.data)
    if (turn !== undefined) await turn.settled
  }

  const chat = await restoreChat({ agent: planner(parsed.data), includeToolResults: true })
  return Response.json(chat)
}
