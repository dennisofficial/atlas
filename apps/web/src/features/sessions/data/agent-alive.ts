import { EAgentStatus } from '@dltech/atlas-core'

const ENDED: ReadonlySet<EAgentStatus> = new Set([
  EAgentStatus.Finished,
  EAgentStatus.Failed,
  EAgentStatus.Stopped,
])

export const agentAlive = (status: EAgentStatus): boolean => !ENDED.has(status)
