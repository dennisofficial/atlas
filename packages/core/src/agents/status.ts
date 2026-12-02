import { EKilledBy } from '../shells/status'

export enum EAgentStatus {
  Running = 'running',
  Finished = 'finished',
  Failed = 'failed',
  Stopped = 'stopped',
  Blocked = 'blocked',
  Paused = 'paused',
  WaitingForModel = 'waiting-for-model',
}

export type AgentEnding = {
  status: EAgentStatus
  turns: number
  toolCalls: number
  killedBy?: EKilledBy | undefined
  failureCause?: string | undefined
}

export const countedNoun = ({ count, noun }: { count: number; noun: string }): string =>
  count === 1 ? `1 ${noun}` : `${count} ${noun}s`

const effort = (ending: AgentEnding): string =>
  `${countedNoun({ count: ending.turns, noun: 'turn' })} and ${countedNoun({ count: ending.toolCalls, noun: 'tool call' })}`

export const attributedStop = ({
  status,
  killedBy,
}: {
  status: EAgentStatus
  killedBy: EKilledBy | undefined
}): EKilledBy | undefined => (status === EAgentStatus.Stopped ? killedBy : undefined)

function stopped(killedBy: EKilledBy | undefined): string {
  if (killedBy === EKilledBy.User) return 'was stopped by the operator after'
  if (killedBy === EKilledBy.Model) return 'was stopped at your request after'
  if (killedBy === EKilledBy.SessionEnd) return 'was stopped when the sandbox went to sleep, after'
  if (killedBy === EKilledBy.Unrecorded) {
    return 'was lost before anything recorded how it ended, after'
  }
  if (killedBy === EKilledBy.ContainerSwitch) {
    return 'moved with the session and is resuming there, after'
  }
  return 'was stopped after'
}

function outcome(ending: AgentEnding): string {
  if (ending.status === EAgentStatus.Failed) return 'failed after'
  if (ending.status === EAgentStatus.Stopped) return stopped(ending.killedBy)
  if (ending.status === EAgentStatus.Running) return 'is still running after'
  if (ending.status === EAgentStatus.Blocked) {
    return 'is blocked on an approval it cannot answer, after'
  }
  if (ending.status === EAgentStatus.Paused) return 'was paused as the session moved, after'
  if (ending.status === EAgentStatus.WaitingForModel) {
    return 'is waiting for model access, after'
  }
  return 'finished after'
}

export const NO_RECORDED_FAILURE_CAUSE = 'Atlas recorded no cause for this failure.'

export const agentFailureOf = (args: {
  status: EAgentStatus
  failureCause: string | undefined
}): string | undefined => {
  if (args.status !== EAgentStatus.Failed) return undefined
  return args.failureCause ?? NO_RECORDED_FAILURE_CAUSE
}

export function agentEnding(ending: AgentEnding): string {
  if (ending.status === EAgentStatus.Failed && ending.failureCause !== undefined) {
    return `failed — ${ending.failureCause}`
  }
  return `${outcome(ending)} ${effort(ending)}`
}
