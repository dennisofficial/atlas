import { EMergePolicy } from '@dltech/atlas-core'
import type { FactoryJob } from '@dltech/atlas-protocol'

import { timezoneCityOf } from '../routines/routine-day-words'
import { scheduleSummaryOf } from '../routines/routine-schedule'

export const MERGE_POLICY_OPTIONS: readonly { value: EMergePolicy; label: string }[] = [
  { value: EMergePolicy.Manual, label: 'I’ll merge' },
  { value: EMergePolicy.WhenGreen, label: 'Auto-merge after checks' },
]

export const timezoneLabelOf = (zone: string): string => {
  const city = zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone
  return zone.includes('/') ? `${city} time` : city
}

export const factoryJobScheduleLineOf = ({
  job,
  factoryOn,
}: {
  job: FactoryJob
  factoryOn: boolean
}): string => {
  if (!factoryOn) return 'Factory is off'
  const { enabled, cron, timezone } = job.routine
  return enabled ? `${scheduleSummaryOf(cron)} · ${timezoneCityOf(timezone)}` : 'Paused'
}

export const decisionsWaitingWordsOf = (count: number): string =>
  `${count} ${count === 1 ? 'decision' : 'decisions'} waiting`
