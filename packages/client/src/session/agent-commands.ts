import type { SessionCommandInput, SessionCommandOutput } from '@dltech/atlas-protocol'

export const AGENT_COMMAND = 'agent'

export type AgentCommandApi = {
  command(input: SessionCommandInput): Promise<SessionCommandOutput>
}

type AgentTarget = { api: AgentCommandApi; sessionId: string; agentId: string }

export const requestAgentStop = async (args: AgentTarget): Promise<void> => {
  await args.api.command({
    sessionId: args.sessionId,
    name: AGENT_COMMAND,
    args: { action: 'stop', agentId: args.agentId },
  })
}

export const requestAgentSay = async (
  args: AgentTarget & { text: string; clientId?: string | undefined },
): Promise<void> => {
  const text = args.text.trim()
  if (text === '') return
  await args.api.command({
    sessionId: args.sessionId,
    name: AGENT_COMMAND,
    args: {
      action: 'say',
      agentId: args.agentId,
      text,
      ...(args.clientId === undefined ? {} : { clientId: args.clientId }),
    },
  })
}
