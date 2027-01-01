import { isFailedFactoryRun } from '@dltech/atlas-core'
import type { FactoryProjectSummary, Routine, SessionSummary } from '@dltech/atlas-protocol'

import {
  ERoutineRunState,
  liveSessionStatesOf,
  ROUTINE_RUN_WORD,
  routineRunStateOf,
} from '../routines/routine-run-state'
import { decisionsWaitingWordsOf } from './factory-words'

export enum EFactoryProjectState {
  On = 'on',
  Off = 'off',
  None = 'none',
}

export enum EFactoryBadge {
  Decisions = 'decisions',
  Failed = 'failed',
  Waiting = 'waiting',
  Off = 'off',
}

export type FactoryBadge = { kind: EFactoryBadge; label: string }

export const factoryProjectStateOf = (
  summary: Pick<FactoryProjectSummary, 'factory'>,
): EFactoryProjectState => {
  if (summary.factory === null) return EFactoryProjectState.None
  return summary.factory.enabled ? EFactoryProjectState.On : EFactoryProjectState.Off
}

const STATE_ORDER: readonly EFactoryProjectState[] = [
  EFactoryProjectState.On,
  EFactoryProjectState.Off,
  EFactoryProjectState.None,
]

export const orderedFactoryProjectsOf = (
  projects: readonly FactoryProjectSummary[],
): readonly FactoryProjectSummary[] =>
  [...projects].sort(
    (left, right) =>
      STATE_ORDER.indexOf(factoryProjectStateOf(left)) -
      STATE_ORDER.indexOf(factoryProjectStateOf(right)),
  )

export const withLiveProjectRuns = (args: {
  projects: readonly FactoryProjectSummary[]
  sessions: readonly SessionSummary[]
}): readonly FactoryProjectSummary[] => {
  const states = liveSessionStatesOf(args.sessions)
  return args.projects.map((summary) => {
    const lastRuns = summary.lastRuns.map((run) => ({
      ...run,
      state: (run.sessionId === null ? undefined : states.get(run.sessionId)) ?? run.state,
    }))
    const failedJobs = lastRuns
      .filter(isFailedFactoryRun)
      .map(({ routineId, name, at, reason, sessionId }) => ({
        routineId,
        name,
        at,
        reason,
        sessionId,
      }))
    return { ...summary, lastRuns, failedJobs }
  })
}

export const hasFactoryRunOf = (args: {
  routines: readonly Routine[]
  projectId: string
}): boolean =>
  args.routines.some(
    (routine) =>
      routine.projectId === args.projectId &&
      (routine.jobKind ?? null) !== null &&
      routine.lastRunAt !== null,
  )

const workLineOf = (summary: Pick<FactoryProjectSummary, 'shipped' | 'inReview'>): string =>
  [
    summary.shipped > 0 ? `${summary.shipped} shipped` : null,
    summary.inReview > 0 ? `${summary.inReview} in review` : null,
  ]
    .filter((part) => part !== null)
    .join(' · ')

const waitingJobsOf = (summary: Pick<FactoryProjectSummary, 'lastRuns'>) =>
  summary.lastRuns.filter((run) => routineRunStateOf(run) === ERoutineRunState.Waiting)

export const factoryProjectAlertsOf = (summary: FactoryProjectSummary): boolean =>
  factoryProjectStateOf(summary) === EFactoryProjectState.On &&
  (summary.failedJobs.length > 0 || waitingJobsOf(summary).length > 0)

export const factoryProjectLineOf = (args: {
  summary: FactoryProjectSummary
  hasRun: boolean
}): string => {
  const { summary, hasRun } = args
  const state = factoryProjectStateOf(summary)
  if (state === EFactoryProjectState.None) return 'Choose jobs and a schedule'
  if (state === EFactoryProjectState.Off) return 'Off. Jobs and backlog are kept'
  const [failed, ...others] = summary.failedJobs
  if (failed !== undefined) {
    return others.length === 0 ? `${failed.name} failed` : `${others.length + 1} jobs failed`
  }
  const [waiting, ...alsoWaiting] = waitingJobsOf(summary)
  if (waiting !== undefined) {
    return alsoWaiting.length === 0
      ? `${waiting.name} is waiting for you`
      : `${alsoWaiting.length + 1} jobs are waiting for you`
  }
  const work = workLineOf(summary)
  if (work !== '') return work
  if (summary.decisions > 0) return decisionsWaitingWordsOf(summary.decisions)
  return hasRun ? 'No changes needed' : 'First run scheduled'
}

export const factoryProjectBadgesOf = (summary: FactoryProjectSummary): readonly FactoryBadge[] => {
  const badges: FactoryBadge[] = []
  if (summary.decisions > 0) {
    badges.push({ kind: EFactoryBadge.Decisions, label: String(summary.decisions) })
  }
  if (factoryProjectStateOf(summary) !== EFactoryProjectState.On) {
    return [...badges, { kind: EFactoryBadge.Off, label: 'Off' }]
  }
  if (summary.failedJobs.length > 0) {
    return [...badges, { kind: EFactoryBadge.Failed, label: 'Failed' }]
  }
  if (waitingJobsOf(summary).length > 0) {
    badges.push({
      kind: EFactoryBadge.Waiting,
      label: ROUTINE_RUN_WORD[ERoutineRunState.Waiting],
    })
  }
  return badges
}
