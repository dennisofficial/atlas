import { ESessionDisplay, isSessionUnreadOf, sessionDisplayOf } from '@dltech/atlas-client/stream'
import type { ESessionStatus, PodPower } from '@dltech/atlas-core'

import type { PullRequestEntry } from '@dltech/atlas-session-details'

import { EThreadStatus } from './thread-status'

export type RowView = {
  status: ESessionStatus | undefined
  power: PodPower | undefined
  branch: string | undefined
  model: string | undefined
  pullRequest: PullRequestEntry | undefined
  routineId: string | undefined
  lastAssistantSeq: number
  readSeq: number | null
}

const ICON: Record<ESessionDisplay, EThreadStatus> = {
  [ESessionDisplay.Starting]: EThreadStatus.Starting,
  [ESessionDisplay.StartFailed]: EThreadStatus.Failed,
  [ESessionDisplay.PodFailed]: EThreadStatus.PodFailed,
  [ESessionDisplay.Working]: EThreadStatus.Running,
  [ESessionDisplay.WaitingForYou]: EThreadStatus.Awaiting,
  [ESessionDisplay.Idle]: EThreadStatus.Idle,
  [ESessionDisplay.Parked]: EThreadStatus.Parked,
  [ESessionDisplay.Failed]: EThreadStatus.Failed,
}

const displayOf = (view: RowView): ESessionDisplay | undefined =>
  sessionDisplayOf({ state: view.status, power: view.power })

export const statusIconOf = (view: RowView | undefined): EThreadStatus | undefined => {
  if (view === undefined) return undefined
  const display = displayOf(view)
  return display === undefined ? undefined : ICON[display]
}

export const isSessionWaiting = (view: RowView): boolean =>
  displayOf(view) === ESessionDisplay.WaitingForYou

export const isSessionUnread = (args: { view: RowView; active: boolean }): boolean => {
  if (args.active) return false
  return isSessionUnreadOf({
    display: displayOf(args.view),
    lastAssistantSeq: args.view.lastAssistantSeq,
    readSeq: args.view.readSeq,
  })
}
