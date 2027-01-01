import type { FactoryJob } from '@dltech/atlas-protocol'

import { scheduleSummaryOf } from '../routines/routine-schedule'
import { EMergePolicy } from '@dltech/atlas-core'

export const MERGE_POLICY_OPTIONS: readonly { value: EMergePolicy; label: string }[] = [
  { value: EMergePolicy.Manual, label: 'I’ll merge' },
  { value: EMergePolicy.WhenGreen, label: 'Auto-merge after checks' },
]

const DAY_MS = 86_400_000
const DAYS_PER_WEEK = 7

export const timezoneLabelOf = (zone: string): string => {
  const city = zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone
  return zone.includes('/') ? `${city} time` : city
}

export const timezoneCityOf = (zone: string): string =>
  zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone

const dayNumberOf = (args: { at: number; timeZone: string }): number => {
  const day = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: args.timeZone,
  }).format(args.at)
  return Math.round(Date.parse(`${day}T00:00:00.000Z`) / DAY_MS)
}

export const factoryDayWordOf = (args: { iso: string; now: number; timeZone: string }): string => {
  const { now, timeZone } = args
  const at = Date.parse(args.iso)
  const apart = dayNumberOf({ at, timeZone }) - dayNumberOf({ at: now, timeZone })
  if (apart === 0) return 'Today'
  if (apart === 1) return 'Tomorrow'
  if (apart === -1) return 'Yesterday'
  const near = Math.abs(apart) < DAYS_PER_WEEK
  return new Date(at).toLocaleDateString('en-GB', {
    timeZone,
    ...(near ? { weekday: 'long' } : { day: 'numeric', month: 'short' }),
  })
}

const clockOf = (args: { iso: string; timeZone: string }): string =>
  new Date(args.iso).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: args.timeZone,
  })

export const factoryTimeWordsOf = (args: { iso: string; now: number; timeZone: string }): string =>
  `${factoryDayWordOf(args)} at ${clockOf(args)}`

export const factoryDayTimeOf = (args: { iso: string; now: number; timeZone: string }): string =>
  `${factoryDayWordOf(args)} · ${clockOf(args)}`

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
