import { BACKLOG_STATE_WORD, backlogMetaOf } from '@dltech/atlas-client/backlog'
import { EBacklogState } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import type { SemanticTheme } from '@dltech/atlas-ui/tokens'
import {
  Circle,
  CircleCheck,
  CircleDot,
  CircleHelp,
  CircleSlash,
  GitPullRequest,
  type LucideIcon,
} from 'lucide-react-native'

export const STATE_ICON: Record<EBacklogState, LucideIcon> = {
  [EBacklogState.Found]: Circle,
  [EBacklogState.InProgress]: CircleDot,
  [EBacklogState.InReview]: GitPullRequest,
  [EBacklogState.NeedsDecision]: CircleHelp,
  [EBacklogState.Shipped]: CircleCheck,
  [EBacklogState.Dropped]: CircleSlash,
}

export const stateColorOf = ({
  state,
  theme,
}: {
  state: EBacklogState
  theme: SemanticTheme
}): string => {
  if (state === EBacklogState.InProgress) return theme.foreground
  if (state === EBacklogState.InReview) return theme.prOpen
  if (state === EBacklogState.Shipped) return theme.prMerged
  if (state === EBacklogState.NeedsDecision) return theme.warning
  return theme.mutedForeground
}

export const backlogRowMetaOf = (item: BacklogItemSummary): string =>
  [
    `#${item.number}`,
    item.state === EBacklogState.Found ? null : BACKLOG_STATE_WORD[item.state],
    ...backlogMetaOf(item),
    item.holderTitle,
  ]
    .filter((part) => part !== null)
    .join(' · ')
