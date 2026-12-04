import {
  ESessionDisplay,
  sessionDisplayOf,
  type SessionSnapshot,
} from '@dltech/atlas-client/stream'

import { EHeaderState } from '@/features/threads/data/header-model'

export { canReconnectOf, isSessionWorking, sessionStateLineOf } from '@dltech/atlas-client/stream'

type Status = SessionSnapshot['status']

const HEADER_OF_DISPLAY: Record<ESessionDisplay, EHeaderState> = {
  [ESessionDisplay.Starting]: EHeaderState.PodStarting,
  [ESessionDisplay.StartFailed]: EHeaderState.Failed,
  [ESessionDisplay.PodFailed]: EHeaderState.PodFailed,
  [ESessionDisplay.Working]: EHeaderState.Running,
  [ESessionDisplay.WaitingForYou]: EHeaderState.NeedsYou,
  [ESessionDisplay.Idle]: EHeaderState.Idle,
  [ESessionDisplay.Parked]: EHeaderState.Idle,
  [ESessionDisplay.Failed]: EHeaderState.Failed,
}

export const headerStateOfSession = (status: Status): EHeaderState => {
  if (status === undefined) return EHeaderState.Idle
  const display = sessionDisplayOf({ state: status.state, power: status.pod?.power })
  return display === undefined ? EHeaderState.Idle : HEADER_OF_DISPLAY[display]
}
