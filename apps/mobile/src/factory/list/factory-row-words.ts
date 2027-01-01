import {
  decisionsWaitingWordsOf,
  EFactoryProjectState,
  factoryProjectStateOf,
} from '@dltech/atlas-client/factory'
import { timeWordsOf } from '@dltech/atlas-client/routines'
import type { FactoryProjectSummary } from '@dltech/atlas-protocol'

export const factoryRowTrailingOf = ({
  summary,
  now,
  timeZone,
}: {
  summary: FactoryProjectSummary
  now: number
  timeZone: string
}): string => {
  const state = factoryProjectStateOf(summary)
  if (state === EFactoryProjectState.None) return 'Set up'
  if (state === EFactoryProjectState.Off) return 'Off'
  const { nextRunAt } = summary
  return nextRunAt === null ? 'Paused' : timeWordsOf({ iso: nextRunAt, now, timeZone })
}

export const factoryRowLabelOf = ({
  summary,
  line,
  trailing,
}: {
  summary: FactoryProjectSummary
  line: string
  trailing: string
}): string => {
  const scheduled =
    factoryProjectStateOf(summary) === EFactoryProjectState.On && summary.nextRunAt !== null
  return [
    summary.projectName,
    summary.decisions > 0 ? decisionsWaitingWordsOf(summary.decisions) : null,
    line,
    scheduled ? `next run ${trailing}` : trailing,
  ]
    .filter((part) => part !== null)
    .join(', ')
}
