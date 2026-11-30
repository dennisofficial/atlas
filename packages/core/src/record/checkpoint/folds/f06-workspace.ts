import type { ESetupPhase } from '../../../workspace/setup-notice'
import type { RecordEvent } from '../../event'
import {
  EWorkspaceStep,
  EWorkspaceStepState,
  lastPrepareFailure,
  type PrepareFailure,
  type WorkspaceRecord,
} from '../../workspace'
import { setupInFlightOf, workspaceStepsOf } from '../../workspace-steps'
import { isCached, type StepInput } from '../types'

export type WorkspaceEvent = Extract<
  RecordEvent,
  { type: 'workspace-step' | 'workspace-prepare-failed' | 'workspace-attempt-started' }
>

export type RetainedWorkspaceEvent = { event: WorkspaceEvent; effective: number }

export type WorkspaceFold = {
  retained: readonly RetainedWorkspaceEvent[]
  latest: number
  position: number
  prepared: boolean
  countsPrepared: boolean
  setupReportPhases: readonly ESetupPhase[]
}

export const initial: WorkspaceFold = {
  retained: [],
  latest: 0,
  position: 0,
  prepared: false,
  countsPrepared: false,
  setupReportPhases: [],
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

export const step = (fold: WorkspaceFold, input: StepInput): WorkspaceFold => {
  if (!isCached(input)) return fold
  const { event } = input
  if (isWorkspaceEvent(event)) return withWorkspaceEvent(fold, event)
  if (event.type === 'workspace-prepared') {
    return { ...fold, prepared: true, countsPrepared: true }
  }
  if (event.type === 'user-said') return { ...fold, countsPrepared: true }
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

export const activeFailureOfFold = (fold: WorkspaceFold): PrepareFailure | undefined =>
  fold.prepared ? undefined : lastPrepareFailureOfFold(fold)

export const workspaceRecordOfFold = (fold: WorkspaceFold): WorkspaceRecord => ({
  prepared: fold.prepared,
  failure: lastPrepareFailureOfFold(fold),
})
