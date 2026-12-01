import { ESubscriptionActor } from '@dltech/atlas-core'

import type { SubscriptionRow } from './subscription-rows'

const ACTOR_LABEL: Record<ESubscriptionActor, string> = {
  [ESubscriptionActor.Agent]: 'Agent',
  [ESubscriptionActor.Operator]: 'You',
  [ESubscriptionActor.Provider]: 'Provider',
  [ESubscriptionActor.Clock]: 'Timer',
}

export const actorLabelOf = (actor: ESubscriptionActor): string => ACTOR_LABEL[actor]

export const subscriptionMetaOf = (row: SubscriptionRow): string =>
  [...row.presentation.meta, `by ${actorLabelOf(row.createdBy)}`]
    .filter((part) => part.length > 0)
    .join(', ')

export type SubscriptionTitle = { number: string | undefined; text: string }

const NUMBERED_TITLE = /^(#\d+)(?:\s+([\s\S]+))?$/

export const subscriptionTitleOf = (title: string): SubscriptionTitle => {
  const match = NUMBERED_TITLE.exec(title)
  if (match?.[1] === undefined) return { number: undefined, text: title }
  return { number: match[1], text: match[2] ?? '' }
}
