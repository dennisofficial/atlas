import { ESubscriptionTone } from '@dltech/atlas-core'
import { iconNames, type IconName } from 'lucide-react/dynamic'

export const SUBSCRIPTION_TONE_CLASS: Record<ESubscriptionTone, string> = {
  [ESubscriptionTone.Neutral]: 'text-muted-foreground',
  [ESubscriptionTone.Open]: 'text-pr-open',
  [ESubscriptionTone.Merged]: 'text-pr-merged',
  [ESubscriptionTone.Closed]: 'text-pr-closed',
  [ESubscriptionTone.Failed]: 'text-destructive',
  [ESubscriptionTone.Running]: 'text-warning',
}

export const iconNameOf = (name: string): IconName | undefined =>
  iconNames.find((known) => known === name)
