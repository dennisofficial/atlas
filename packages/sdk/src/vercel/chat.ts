import { redactValue } from '../redact'
import type { Agent } from '../types'
import { projectChat } from './chat-projection'
import type { RestoreChatOptions, RestoredApproval, RestoredChat } from './chat-types'
import { redactMessages } from './message-redaction'
import { redactedText } from './ui-chunks'

export type { RestoreChatOptions, RestoredChat, RestoredToolInput } from './chat-types'

const redactedApprovalOf = (args: {
  approval: RestoredApproval
  redact: NonNullable<RestoreChatOptions['redact']>
}): RestoredApproval => ({
  ...args.approval,
  toolName: redactedText({
    redact: args.redact,
    kind: 'text',
    text: args.approval.toolName,
  }),
  input: redactValue({
    redact: args.redact,
    value: args.approval.input,
    kind: 'tool-input',
    toolName: args.approval.toolName,
  }),
  reason: redactedText({ redact: args.redact, kind: 'text', text: args.approval.reason }),
})

export const restoreChat = async (
  args: { agent: Agent } & RestoreChatOptions,
): Promise<RestoredChat> => {
  const { agent, ...options } = args
  const { rows, status } = agent.snapshot
    ? await agent.snapshot()
    : { status: await agent.status(), rows: await agent.history() }
  const { messages, pendingApproval } = projectChat({ rows, status, options })
  const redact = options.redact
  if (redact === undefined) {
    return { status, messages, ...(pendingApproval === undefined ? {} : { pendingApproval }) }
  }
  return {
    status,
    messages: redactMessages({ messages, redact }),
    ...(pendingApproval === undefined
      ? {}
      : { pendingApproval: redactedApprovalOf({ approval: pendingApproval, redact }) }),
  }
}
