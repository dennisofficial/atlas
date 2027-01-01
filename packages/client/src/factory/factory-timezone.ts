import type { FactoryView } from '@dltech/atlas-protocol'

export const factoryTimezoneOf = (args: {
  view: Pick<FactoryView, 'jobs'>
  preferred: string
  device: string
}): string => args.view.jobs[0]?.routine.timezone ?? (args.preferred.trim() || args.device)
