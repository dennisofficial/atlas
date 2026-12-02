import { systemNotice } from '../../context/envelope'
import type { EventOfType } from '../../events/envelope'
import type { RotationPendingAgent } from '../../events/body'

const LEAD = 'The context will rotate when your sub-agents finish:'

const WAIT =
  'Do not continue the work. Wait for their reports. Then you continue from the handoff brief.'

const agentLineOf = (agent: RotationPendingAgent): string =>
  [agent.agentId, agent.intent ?? agent.agentType]
    .filter((part) => part !== undefined && part.trim() !== '')
    .join(' ')

export function rotationPendingBlock(event: EventOfType<'rotation-pending'>): string {
  return systemNotice({
    kind: 'rotation-pending',
    content: [LEAD, event.agents.map(agentLineOf).join('\n'), WAIT].join('\n\n'),
  })
}
