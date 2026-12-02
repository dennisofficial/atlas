import { TEAMMATE_AGENT_TYPE } from '../../agents/kind'
import { agentLabel } from '../../agents/label'
import { systemContext } from '../../context/envelope'
import type { ThreadId } from '../../events/ids'
import { defineRule, type Rule } from '../rule'
import { appendedAtTail } from './tail-block'

export type RunningAgent = {
  agentId: string
  agentType: string
  intent: string
}

export type RunningAgentsSource = (args: { threadId: ThreadId }) => readonly RunningAgent[]

const SUB_AGENT_LINE =
  'Each sub-agent’s end-turn message arrives on its own, even after this turn ends. A sub-agent that finishes while nothing else is running opens a turn to deliver it.'
const TEAMMATE_LINE =
  'A teammate reports only when it sends an explicit report, and is silent between reports. Going idle never wakes you, so archive a teammate whose work is done now, even while it is still working.'
const WAITING_LINE =
  'Work that does not depend on them can continue meanwhile. If you are only waiting, say what you are waiting for and end your turn. A message you send it steers one. agent_stop({ agentId }) ends one early.'

const guidanceFor = (agents: readonly RunningAgent[]): string =>
  [
    SUB_AGENT_LINE,
    ...(agents.some((agent) => agent.agentType === TEAMMATE_AGENT_TYPE) ? [TEAMMATE_LINE] : []),
    WAITING_LINE,
  ].join(' ')

const lineFor = (agent: RunningAgent): string => `${agent.agentId}  ${agentLabel(agent)}`

export function runningAgentsReminder(agents: readonly RunningAgent[]): string {
  return systemContext({
    slot: 'running-agents',
    key: 'roster',
    content: [
      'These sub-agents you spawned are still running:',
      agents.map(lineFor).join('\n'),
      guidanceFor(agents),
    ].join('\n\n'),
  })
}

export function runningAgentsBlock({
  runningAgents,
}: {
  runningAgents: RunningAgentsSource
}): Rule {
  return defineRule({
    name: 'runningAgentsBlock',
    apply: (input, ctx) => {
      const agents = runningAgents({ threadId: ctx.threadId })
      if (agents.length === 0) return input

      return appendedAtTail({ input, ctx, text: runningAgentsReminder(agents) })
    },
  })
}
