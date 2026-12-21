import { EPlanStatus, type Event } from '@dltech/atlas-core'

export const turnCountOf = (events: readonly Event[]): number =>
  events.filter((event) => event.type === 'user-said').length

export const turnsLabelOf = (turns: number): string => `${turns} ${turns === 1 ? 'turn' : 'turns'}`

export const planCountOf = (tasks: readonly { status: EPlanStatus }[]): string =>
  `${tasks.filter((task) => task.status === EPlanStatus.Completed).length}/${tasks.length}`

export const planDoneLabelOf = (args: { hidden: number; expanded: boolean }): string =>
  args.expanded ? 'Show fewer' : `${args.hidden} earlier done`

export const earlierLabelOf = (args: { hidden: number; failed: boolean }): string =>
  `+${args.hidden} earlier${args.failed ? ', one failed' : ''}`

export const settledLabelOf = (args: {
  collapsed: number
  expanded: boolean
  failed: boolean
}): string =>
  args.expanded ? 'Show fewer' : `${args.collapsed} settled${args.failed ? ', one failed' : ''}`
