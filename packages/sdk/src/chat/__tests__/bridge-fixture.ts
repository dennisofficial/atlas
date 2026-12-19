import { createMemoryState } from '@chat-adapter/state-memory'
import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { Chat } from 'chat'

import { createAgent, type Agent, type Redact } from '../../index'
import { chatAgent, type ChatAgentOptions } from '../index'

import { fakeAdapter, messageOf } from './fake-adapter'

export { messageOf }

export const threadId = 'fake:C1:t1'

export const openBot = async () => {
  const fake = fakeAdapter()
  const state = createMemoryState()
  await state.connect()
  const bot = new Chat({
    userName: 'atlas',
    adapters: { fake: fake.adapter },
    state,
    streamingUpdateIntervalMs: 0,
    fallbackStreamingPlaceholderText: null,
    logger: 'silent',
  })
  return { fake, bot }
}

export type BridgeArgs = {
  steps: readonly ScriptedModelStep[]
  redact?: Redact | undefined
  onError?: ((error: unknown) => void) | undefined
  authorizeApproval?: ChatAgentOptions['authorizeApproval']
  approvals?: boolean | undefined
  maxAgents?: number | undefined
  onAgent?: ((agent: Agent, threadId: string) => void) | undefined
}

export const openBridge = async (args: BridgeArgs) => {
  const opened = await openBot()
  const models: ScriptedModel[] = []
  const threads: string[] = []
  chatAgent({
    bot: opened.bot,
    ...(args.redact === undefined ? {} : { redact: args.redact }),
    ...(args.onError === undefined ? {} : { onError: args.onError }),
    ...(args.approvals === undefined ? {} : { approvals: args.approvals }),
    ...(args.maxAgents === undefined ? {} : { maxAgents: args.maxAgents }),
    ...(args.authorizeApproval === undefined ? {} : { authorizeApproval: args.authorizeApproval }),
    agent: ({ threadId: id }) => {
      threads.push(id)
      const model = new ScriptedModel([...args.steps])
      models.push(model)
      const agent = createAgent({ model, threadId: id, analytics: false })
      args.onAgent?.(agent, id)
      return agent
    },
  })
  return { ...opened, models, threads }
}

export const user = {
  userId: 'U1',
  userName: 'dennis',
  fullName: 'Dennis',
  isBot: false,
  isMe: false,
}

export const postedText = (recorded: readonly { text: string }[]): string =>
  recorded.map((row) => row.text).join('\n')
