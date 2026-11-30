import type { ESetupPhase } from '../../../workspace/setup-notice'
import type { RecordEvent } from '../../event'
import { ESandboxWakeOutcome } from '../../sandbox-wake'
import {
  EWorkspaceStep,
  EWorkspaceStepState,
  WAKE_FAILURES_BEFORE_HOLD,
  lastPrepareFailure,
  type PrepareFailure,
  type WorkspaceRecord,
} from '../../workspace'
import type { PreparedOn } from '../../workspace-instance'
import { setupInFlightOf, workspaceStepsOf } from '../../workspace-steps'
import { isCached, type StepInput } from '../types'

export type WorkspaceEvent = Extract<
  RecordEvent,
  { type: 'workspace-step' | 'workspace-prepare-failed' | 'workspace-attempt-started' }
>

export type RetainedWorkspaceEvent = { event: WorkspaceEvent; effective: number }

export type WakeFailures = {
  count: number
  maxInboxHead: number | undefined
  last: { reason: string; at: string } | undefined
}

export const NO_WAKE_FAILURES: WakeFailures = { count: 0, maxInboxHead: undefined, last: undefined }

export type WorkspaceFold = {
  retained: readonly RetainedWorkspaceEvent[]
  latest: number
  position: number
  prepared: boolean
  countsPrepared: boolean
  setupReportPhases: readonly ESetupPhase[]
  preparedInstance: { instanceId: string | undefined } | undefined
  hasRecordedInstance: boolean
  wakeFailures: WakeFailures
}

export const initial: WorkspaceFold = {
  retained: [],
  latest: 0,
  position: 0,
  prepared: false,
  countsPrepared: false,
  setupReportPhases: [],
  preparedInstance: undefined,
  hasRecordedInstance: false,
  wakeFailures: NO_WAKE_FAILURES,
}

const isWorkspaceEvent = (event: RecordEvent): event is WorkspaceEvent =>
  event.type === 'workspace-step' ||
  event.type === 'workspace-prepare-failed' ||
  event.type === 'workspace-attempt-started'

const withAttempt = (fold: WorkspaceFold, attempt: number): WorkspaceFold => {
  const latest = Math.max(fold.latest, attempt)
  return {
    ...fold,
    latest,
    position: attempt,
    retained:
      latest === fold.latest
        ? fold.retained
        : fold.retained.filter(
            (kept) => kept.event.type === 'workspace-attempt-started' || kept.effective >= latest,
          ),
  }
}

const withWorkspaceEvent = (fold: WorkspaceFold, event: WorkspaceEvent): WorkspaceFold => {
  if (event.type === 'workspace-attempt-started') {
    const attempted = withAttempt(fold, event.attempt)
    return { ...attempted, retained: [...attempted.retained, { event, effective: event.attempt }] }
  }
  const effective = event.attempt ?? fold.position
  const live = fold.latest === 0 || effective >= fold.latest
  const retained = live ? [...fold.retained, { event, effective }] : fold.retained
  const startsSetup =
    event.type === 'workspace-step' &&
    event.step === EWorkspaceStep.Setup &&
    event.state === EWorkspaceStepState.Started
  return { ...fold, retained, setupReportPhases: startsSetup ? [] : fold.setupReportPhases }
}

const withWakeEnded = (
  fold: WorkspaceFold,
  event: Extract<RecordEvent, { type: 'sandbox-wake-ended' }>,
): WorkspaceFold => {
  if (event.outcome === ESandboxWakeOutcome.Ready) {
    return { ...fold, wakeFailures: NO_WAKE_FAILURES }
  }
  const { wakeFailures } = fold
  const heads = [wakeFailures.maxInboxHead, event.inboxHead].filter(
    (head): head is number => head !== undefined,
  )
  return {
    ...fold,
    wakeFailures: {
      count: wakeFailures.count + 1,
      maxInboxHead: heads.length === 0 ? undefined : Math.max(...heads),
      last: { reason: event.reason ?? '', at: event.at },
    },
  }
}

export const step = (fold: WorkspaceFold, input: StepInput): WorkspaceFold => {
  if (!isCached(input)) return fold
  const { event } = input
  if (isWorkspaceEvent(event)) return withWorkspaceEvent(fold, event)
  if (event.type === 'workspace-prepared') {
    return {
      ...fold,
      prepared: true,
      countsPrepared: true,
      preparedInstance: { instanceId: event.instanceId },
      hasRecordedInstance: fold.hasRecordedInstance || event.instanceId !== undefined,
    }
  }
  if (event.type === 'user-said') {
    return { ...fold, countsPrepared: true, wakeFailures: NO_WAKE_FAILURES }
  }
  if (event.type === 'sandbox-wake-ended') return withWakeEnded(fold, event)
  if (event.type === 'sandbox-setup-reported' && event.phase !== undefined) {
    return { ...fold, setupReportPhases: [...fold.setupReportPhases, event.phase] }
  }
  return fold
}

const retainedEventsOf = (fold: WorkspaceFold): readonly RecordEvent[] =>
  fold.retained.map((kept) => kept.event)

export const workspaceStepsOfFold = (fold: WorkspaceFold) =>
  workspaceStepsOf(retainedEventsOf(fold))

export const setupInFlightOfFold = (fold: WorkspaceFold): boolean =>
  setupInFlightOf(retainedEventsOf(fold))

export const lastPrepareFailureOfFold = (fold: WorkspaceFold): PrepareFailure | undefined =>
  lastPrepareFailure(retainedEventsOf(fold))

export const wakeFailureOfFold = (fold: WorkspaceFold): PrepareFailure | undefined => {
  const { count, maxInboxHead, last } = fold.wakeFailures
  if (count < WAKE_FAILURES_BEFORE_HOLD || maxInboxHead === undefined || last === undefined) {
    return undefined
  }
  return { inboxHead: maxInboxHead, reason: last.reason, at: last.at }
}

export const activeFailureOfFold = (fold: WorkspaceFold): PrepareFailure | undefined =>
  fold.prepared ? wakeFailureOfFold(fold) : lastPrepareFailureOfFold(fold)

export const preparedOnOfFold = (fold: WorkspaceFold): PreparedOn | undefined =>
  fold.preparedInstance === undefined || setupInFlightOfFold(fold)
    ? undefined
    : fold.preparedInstance

export const workspaceRecordOfFold = (fold: WorkspaceFold): WorkspaceRecord => ({
  prepared: fold.prepared,
  failure: lastPrepareFailureOfFold(fold),
})
