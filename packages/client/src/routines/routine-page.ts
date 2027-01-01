import {
  isRoutineFinished,
  type BacklogItemSummary,
  type Routine,
  type RoutineRunRow,
  type SessionSummary,
} from '@dltech/atlas-protocol'

import { dayTimeOf, timeWordsOf, timezoneCityOf } from './routine-day-words'
import { routineModelLineOf } from './routine-detail'
import { clockAt, dateAt, relativeOf } from './routine-format'
import { ROUTINE_PUBLISHER_LABEL, routinePublisherLabelOf } from './routine-publisher'
import { EStatusKind, runStatusOf, type PageStatus } from './routine-run-status'
import { scheduleSummaryOf } from './routine-schedule'
import { pushedSessionStateOf } from './routine-state'

const SHIPPED_WINDOW_MS = 7 * 86_400_000

export const standingRunOf = ({
  routine,
  runs,
}: {
  routine: Pick<Routine, 'lastRunAt' | 'lastSessionId'>
  runs: readonly RoutineRunRow[]
}): RoutineRunRow | null => {
  const held = runs.find((run) => run.outcome === 'started' || run.outcome === 'failed')
  if (held !== undefined) return held
  const { lastRunAt, lastSessionId } = routine
  if (lastRunAt === null || lastSessionId === null) return null
  return {
    runId: `last:${lastSessionId}`,
    scheduledFor: lastRunAt,
    at: lastRunAt,
    outcome: 'started',
    reason: null,
    sessionId: lastSessionId,
    state: null,
  }
}

const restingStatusOf = (routine: Routine): PageStatus | null => {
  const idle = { routineId: routine.routineId, sessionId: null }
  if (isRoutineFinished(routine)) {
    return {
      ...idle,
      kind: EStatusKind.Finished,
      title: 'This one-time routine is finished',
      description: 'Edit its schedule to run it again.',
    }
  }
  if (routine.enabled) return null
  return {
    ...idle,
    kind: EStatusKind.Paused,
    title: 'Routine is paused',
    description: 'Scheduled runs are stopped. The prompt, KPIs and backlog are kept.',
  }
}

export const routinePageStatusOf = ({
  routine,
  runs,
  sessions,
  now,
}: {
  routine: Routine
  runs: readonly RoutineRunRow[]
  sessions: readonly SessionSummary[]
  now: number
}): PageStatus | null => {
  const run = standingRunOf({ routine, runs })
  const lastRun =
    run === null
      ? null
      : {
          ...run,
          state: pushedSessionStateOf({ sessionId: run.sessionId, sessions }) ?? run.state ?? null,
        }
  const { routineId, name, timezone: timeZone } = routine
  const status = runStatusOf({
    routines: [{ routineId, name, lastRun }],
    timeZone,
    describeRunning: ({ at }) =>
      `Started ${clockAt({ iso: at, timeZone })}, ${relativeOf({ from: now, to: at })}. Your schedule hasn’t changed.`,
  })
  return status ?? restingStatusOf(routine)
}

const RELATIVE_DAY = /^(Today|Tomorrow|Yesterday) /

const midSentence = (words: string): string =>
  words.replace(RELATIVE_DAY, (day) => day.toLowerCase())

export const routineHeadlineOf = ({ routine, now }: { routine: Routine; now: number }): string => {
  const { cron, once, nextRunAt, timezone: timeZone } = routine
  const schedule = once
    ? `Once, ${midSentence(timeWordsOf({ iso: nextRunAt, now, timeZone }))}`
    : scheduleSummaryOf(cron)
  const line = `${schedule} · ${timezoneCityOf(timeZone)}`
  return routine.enabled || isRoutineFinished(routine) ? line : `Paused · ${line}`
}

export type RoutineShipped = {
  title: string
  items: readonly BacklogItemSummary[]
  note: string | null
}

export const routineShippedOf = ({
  items,
  total,
  since,
  now,
}: {
  items: readonly BacklogItemSummary[]
  total: number
  since: string | null
  now: number
}): RoutineShipped => {
  const from = since === null ? now - SHIPPED_WINDOW_MS : Date.parse(since)
  const shown = items.filter((item) => item.closedAt !== null && Date.parse(item.closedAt) >= from)
  const cut = items.length < total && shown.length === items.length
  return {
    title: since === null ? 'Shipped in the last 7 days' : 'Shipped since your last visit',
    items: shown,
    note: cut ? `Only the latest ${items.length} of ${total} shipped items are loaded.` : null,
  }
}

export type RoutineFact = { label: string; value: string }

const nextRunWordsOf = ({ routine, now }: { routine: Routine; now: number }): string => {
  if (isRoutineFinished(routine)) return 'None'
  if (!routine.enabled) return 'None while paused'
  const { nextRunAt: iso, timezone: timeZone } = routine
  return `${dateAt({ iso, timeZone })} · ${relativeOf({ from: now, to: iso })}`
}

export const routineFactsOf = ({
  routine,
  projectName,
  models,
  now,
}: {
  routine: Routine
  projectName: string
  models: readonly { id: string; label: string }[]
  now: number
}): readonly RoutineFact[] => {
  const model = routineModelLineOf({ routine, models })
  const { cron, once, nextRunAt, timezone } = routine
  const schedule = once
    ? `Once, ${midSentence(dayTimeOf({ iso: nextRunAt, now, timeZone: timezone }))}`
    : scheduleSummaryOf(cron)
  return [
    { label: 'Schedule', value: `${schedule} · ${timezone}` },
    { label: 'Next run', value: nextRunWordsOf({ routine, now }) },
    { label: 'Project', value: projectName },
    { label: ROUTINE_PUBLISHER_LABEL, value: routinePublisherLabelOf(routine.publisher) },
    { label: 'Model', value: [model.label, ...model.details].join(' · ') },
  ]
}
