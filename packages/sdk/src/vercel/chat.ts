import type { Agent } from '../types'
import { projectChat } from './chat-projection'
import type { RestoreChatOptions, RestoredChat } from './chat-types'

export type { RestoreChatOptions, RestoredChat, RestoredToolInput } from './chat-types'

export const restoreChat = async (
  args: { agent: Agent } & RestoreChatOptions,
): Promise<RestoredChat> => {
  const { agent, ...options } = args
  const { rows, status } = agent.snapshot
    ? await agent.snapshot()
    : { status: await agent.status(), rows: await agent.history() }
  const { messages, pendingApproval } = projectChat({ rows, status, options })
  return { status, messages, ...(pendingApproval === undefined ? {} : { pendingApproval }) }
}
