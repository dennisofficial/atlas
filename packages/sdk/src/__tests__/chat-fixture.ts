import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { tool, type DynamicToolUIPart, type ToolSet, type UIMessage } from 'ai'
import { z } from 'zod'

import {
  createAgent,
  restoreChat,
  sqliteRuntime,
  type Agent,
  type CreateAgentOptions,
  type ModelPort,
  type RestoreChatOptions,
  type RestoredChat,
} from '../index'

type ChatTools = Pick<CreateAgentOptions, 'tools' | 'toolApproval' | 'redact' | 'output'>

export type Chat = {
  agent: (args: { steps: readonly ScriptedModelStep[] } & ChatTools) => Agent
  agentOn: (args: { model: ModelPort } & ChatTools) => Agent
  restore: (
    args?: ChatTools & {
      model?: ModelPort | undefined
      options?: RestoreChatOptions | undefined
    },
  ) => Promise<RestoredChat>
  cleanup: () => Promise<void>
}

const openChat = async (): Promise<Chat> => {
  const directory = await mkdtemp(join(tmpdir(), 'sdk-chat-'))
  const runtime = sqliteRuntime(join(directory, 'thread.sqlite'))
  const agentOn: Chat['agentOn'] = (args) => createAgent({ ...args, runtime, analytics: false })
  return {
    agent: ({ steps, ...rest }) => agentOn({ model: new ScriptedModel([...steps]), ...rest }),
    agentOn,
    restore: ({ model, options, ...rest } = {}) =>
      restoreChat({
        agent: agentOn({ model: model ?? new ScriptedModel([]), ...rest }),
        ...options,
      }),
    cleanup: async () => {
      await runtime.close()
      await rm(directory, { recursive: true, force: true })
    },
  }
}

export const withChat = async (body: (chat: Chat) => Promise<void>): Promise<void> => {
  const chat = await openChat()
  try {
    await body(chat)
  } finally {
    await chat.cleanup()
  }
}

export const writeTool = (ran: string[]): ToolSet => ({
  write: tool({
    description: 'write a file',
    inputSchema: z.object({ path: z.string() }),
    needsApproval: true,
    execute: async ({ path }) => {
      ran.push(path)
      return `wrote ${path}`
    },
  }),
})

export const askOnce: readonly ScriptedModelStep[] = [
  { calls: [{ callId: 'c1', name: 'write', input: { path: 'a.txt' } }] },
]

export const twoAsks: readonly ScriptedModelStep[] = [
  { calls: [{ callId: 'c1', name: 'write', input: { path: 'a.txt' } }] },
  { calls: [{ callId: 'c2', name: 'write', input: { path: 'b.txt' } }] },
  { text: 'all written' },
]

export const answeredMessages = (chat: RestoredChat): UIMessage[] =>
  chat.messages.map((message) => ({
    ...message,
    parts: message.parts.map((part) =>
      part.type === 'dynamic-tool' && part.state === 'approval-requested'
        ? {
            ...part,
            state: 'approval-responded' as const,
            approval: { ...part.approval, approved: true },
          }
        : part,
    ),
  }))

export type ToolPart = DynamicToolUIPart

const isToolPart = (part: UIMessage['parts'][number]): part is ToolPart =>
  part.type === 'dynamic-tool'

export const toolParts = (messages: readonly UIMessage[]): ToolPart[] =>
  messages.flatMap((message) => message.parts.filter(isToolPart))

export const partFor = (chat: RestoredChat, callId: string): ToolPart | undefined =>
  toolParts(chat.messages).find((part) => part.toolCallId === callId)

export const textOf = (message: UIMessage): string =>
  message.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('')

export const userTextsOf = (chat: RestoredChat): string[] =>
  chat.messages.filter((message) => message.role === 'user').map(textOf)

export const pauseOnFirstDelta = (agent: Agent): void => {
  let fired = false
  agent.on('chunk', (event) => {
    if (fired || event.chunk.type !== 'text-delta') return
    fired = true
    agent.interrupt()
  })
}

export const stopOnFirstDelta = (agent: Agent): void => {
  let fired = false
  agent.on('chunk', (event) => {
    if (fired || event.chunk.type !== 'text-delta') return
    fired = true
    void agent.stop()
  })
}
