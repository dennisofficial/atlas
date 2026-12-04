import {
  EPodPowerPhase,
  ESessionActivity,
  ESessionStatus,
  sessionActivityOf,
  type PodPower,
} from '@dltech/atlas-core'

export enum ESessionDisplay {
  Starting = 'starting',
  StartFailed = 'start-failed',
  PodFailed = 'pod-failed',
  Working = 'working',
  WaitingForYou = 'waiting-for-you',
  Idle = 'idle',
  Parked = 'parked',
  Failed = 'failed',
}

const BASE: Record<ESessionStatus, ESessionDisplay> = {
  [ESessionStatus.Failed]: ESessionDisplay.Failed,
  [ESessionStatus.SetupFailed]: ESessionDisplay.StartFailed,
  [ESessionStatus.StartFailed]: ESessionDisplay.StartFailed,
  [ESessionStatus.WaitingForCredentials]: ESessionDisplay.WaitingForYou,
  [ESessionStatus.WaitingForOperator]: ESessionDisplay.WaitingForYou,
  [ESessionStatus.Preparing]: ESessionDisplay.Starting,
  [ESessionStatus.Queued]: ESessionDisplay.Working,
  [ESessionStatus.Thinking]: ESessionDisplay.Working,
  [ESessionStatus.RunningTool]: ESessionDisplay.Working,
  [ESessionStatus.WaitingForSandbox]: ESessionDisplay.Starting,
  [ESessionStatus.RunningCommand]: ESessionDisplay.Working,
  [ESessionStatus.WaitingToRetry]: ESessionDisplay.Working,
  [ESessionStatus.Resuming]: ESessionDisplay.Working,
  [ESessionStatus.WaitingForBackground]: ESessionDisplay.Working,
  [ESessionStatus.Idle]: ESessionDisplay.Idle,
}

const RUNNING_ACTIVITY: ReadonlySet<ESessionActivity> = new Set([
  ESessionActivity.Setup,
  ESessionActivity.Turn,
  ESessionActivity.Command,
])

const TURN_LESS: ReadonlySet<ESessionStatus> = new Set([
  ESessionStatus.Idle,
  ESessionStatus.WaitingForBackground,
])

const PHASE: Partial<Record<EPodPowerPhase, ESessionDisplay>> = {
  [EPodPowerPhase.Starting]: ESessionDisplay.Starting,
  [EPodPowerPhase.Asleep]: ESessionDisplay.Parked,
  [EPodPowerPhase.Stopping]: ESessionDisplay.Parked,
}

export const sessionDisplayOf = (args: {
  state: ESessionStatus | undefined
  power: PodPower | undefined
}): ESessionDisplay | undefined => {
  const { state, power } = args
  if (state === undefined) return undefined
  const phase = power?.phase
  if (phase === EPodPowerPhase.Failed && !RUNNING_ACTIVITY.has(sessionActivityOf(state))) {
    return ESessionDisplay.PodFailed
  }
  const display = BASE[state]
  if (phase === undefined || !TURN_LESS.has(state)) return display
  return PHASE[phase] ?? display
}

export const isSessionUnreadOf = (args: {
  display: ESessionDisplay | undefined
  lastAssistantSeq: number
  readSeq: number | null
}): boolean => {
  if (args.lastAssistantSeq <= 0) return false
  if (args.display === ESessionDisplay.Working) return false
  return args.lastAssistantSeq > (args.readSeq ?? -1)
}
