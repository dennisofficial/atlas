import type { FactoryView } from '@dltech/atlas-protocol'

import { timezoneLabelOf } from './factory-words'

export const factoryTimezoneOf = (args: {
  view: Pick<FactoryView, 'jobs'>
  preferred: string
  device: string
}): string => args.view.jobs[0]?.routine.timezone ?? (args.preferred.trim() || args.device)

export const factoryOtherZoneOf = (args: {
  zone: string | null
  heading: string
}): string | null =>
  args.zone === null || args.zone === args.heading ? null : timezoneLabelOf(args.zone)
