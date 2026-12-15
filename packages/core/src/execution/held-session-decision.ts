import { holdActive } from '../record/lease'
import { EWorkspaceState } from '../record/workspace'

export enum EHeldAction {
  AbortTurn = 'abort-turn',
  ConsumeStop = 'consume-stop',
  Prepare = 'prepare',
  RecordHeldEndings = 'record-held-endings',
  StartTurn = 'start-turn',
  Release = 'release',
  ReleaseArchived = 'release-archived',
  Wait = 'wait',
}

export type HeldSnapshot = {
  draining: boolean
  turn: 'idle' | 'running'
  stopPending: boolean
  archiveStopPending: boolean
  messagePending: boolean
  bookkeepingPending: boolean
  heldEndingPending: boolean
  parked: boolean
  resumable: boolean
  idleDue: boolean
  rotationPending: boolean
  workspace: EWorkspaceState
  preparedBefore: boolean
  retryPending: boolean
  holdUntil: string | null
  now: number
}

const afterFailure = (snapshot: HeldSnapshot): EHeldAction => {
  if (snapshot.retryPending) return EHeldAction.Prepare
  return idleOf(snapshot) ? EHeldAction.Release : EHeldAction.Wait
}

const prepared = (snapshot: HeldSnapshot): EHeldAction => {
  if (snapshot.messagePending || snapshot.resumable) return EHeldAction.StartTurn
  if (snapshot.heldEndingPending) return EHeldAction.RecordHeldEndings
  if (snapshot.bookkeepingPending) return EHeldAction.Wait
  return idleOf(snapshot) ? EHeldAction.Release : EHeldAction.Wait
}

const idleOf = (snapshot: HeldSnapshot): boolean =>
  snapshot.idleDue && !holdActive({ holdUntil: snapshot.holdUntil, now: snapshot.now })

const preparing = (snapshot: HeldSnapshot): EHeldAction => {
  const wanted = snapshot.messagePending || snapshot.resumable
  return snapshot.preparedBefore && wanted ? EHeldAction.StartTurn : EHeldAction.Wait
}

export const decideHeldAction = (snapshot: HeldSnapshot): EHeldAction => {
  if (snapshot.draining) return EHeldAction.Wait
  if (snapshot.archiveStopPending) {
    return snapshot.turn === 'running' ? EHeldAction.AbortTurn : EHeldAction.ReleaseArchived
  }
  if (snapshot.stopPending) {
    return snapshot.turn === 'running' ? EHeldAction.AbortTurn : EHeldAction.ConsumeStop
  }
  if (snapshot.turn === 'running') return EHeldAction.Wait
  if (snapshot.rotationPending && !snapshot.messagePending && !snapshot.bookkeepingPending)
    return EHeldAction.Wait
  if (snapshot.parked && !snapshot.messagePending && !snapshot.bookkeepingPending)
    return EHeldAction.Release
  switch (snapshot.workspace) {
    case EWorkspaceState.Unprepared:
      return EHeldAction.Prepare
    case EWorkspaceState.Preparing:
      return preparing(snapshot)
    case EWorkspaceState.Failed:
      return afterFailure(snapshot)
    case EWorkspaceState.Prepared:
      return prepared(snapshot)
  }
}

export type DrainSnapshot = {
  turn: 'idle' | 'running'
  parked: boolean
  childrenRunning: boolean
  shellsOpen: boolean
  resumable: boolean
  messagePending: boolean
  bookkeepingPending: boolean
  workspace: EWorkspaceState
  retryPending: boolean
  wakeRetryPending: boolean
  holdUntil: string | null
  now: number
}

export const drainWantsHolder = (snapshot: DrainSnapshot): boolean => {
  if (holdActive({ holdUntil: snapshot.holdUntil, now: snapshot.now })) return true
  if (
    snapshot.turn === 'running' ||
    snapshot.messagePending ||
    snapshot.bookkeepingPending ||
    snapshot.wakeRetryPending
  )
    return true
  if (snapshot.parked) return false
  if (snapshot.childrenRunning || snapshot.shellsOpen || snapshot.resumable) return true
  switch (snapshot.workspace) {
    case EWorkspaceState.Unprepared:
    case EWorkspaceState.Preparing:
      return true
    case EWorkspaceState.Failed:
      return snapshot.retryPending
    case EWorkspaceState.Prepared:
      return false
  }
}
