import { ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import {
  type SubscriptionRow,
  subscriptionMetaOf,
  subscriptionTitleOf,
} from '@dltech/atlas-session-details'
import {
  Bell,
  CirclePlay,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  GitPullRequestDraft,
  type LucideIcon,
  Trash2,
} from 'lucide-react-native'

import { DetailsAction } from '../primitives/details-action'
import { DetailsRow } from '../primitives/details-row'
import { DetailsSection } from '../primitives/details-section'
import { FoldedRows } from '../primitives/folded-rows'
import {
  ESubscriptionIcon,
  shownSubscriptionsOf,
  subscriptionIconOf,
  subscriptionToneColorOf,
} from './subscriptions-model'
import { useSubscriptionRemoval } from './use-subscription-removal'

const VISIBLE_SUBSCRIPTIONS = 5

const ICON: Record<ESubscriptionIcon, LucideIcon> = {
  [ESubscriptionIcon.Bell]: Bell,
  [ESubscriptionIcon.PullRequest]: GitPullRequest,
  [ESubscriptionIcon.PullRequestDraft]: GitPullRequestDraft,
  [ESubscriptionIcon.PullRequestClosed]: GitPullRequestClosed,
  [ESubscriptionIcon.Merge]: GitMerge,
  [ESubscriptionIcon.RunPlay]: CirclePlay,
}

const titleTextOf = (title: string): string => {
  const { number, text } = subscriptionTitleOf(title)
  return [number, text].filter((part) => part !== undefined && part.length > 0).join(' ')
}

export const SubscriptionsSection = ({
  sessionId,
  rows,
}: {
  sessionId: string
  rows: readonly SubscriptionRow[]
}) => {
  const theme = useTheme()
  const { removing, failure, remove } = useSubscriptionRemoval({ sessionId, rows })
  const shown = shownSubscriptionsOf({ rows, removing })
  if (shown.length === 0) return null
  return (
    <DetailsSection
      title="Subscriptions"
      trailing={
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {shown.length}
        </Text>
      }
    >
      <FoldedRows
        rows={shown}
        minVisible={VISIBLE_SUBSCRIPTIONS}
        rowKey={(row) => row.id}
        render={(row) => (
          <DetailsRow
            icon={ICON[subscriptionIconOf(row.presentation.icon)]}
            iconColor={subscriptionToneColorOf({ tone: row.presentation.tone, theme })}
            title={titleTextOf(row.presentation.title)}
            meta={subscriptionMetaOf(row)}
            trailing={
              <DetailsAction
                label={`Remove ${row.presentation.title}`}
                icon={Trash2}
                onPress={() => remove(row.id)}
              />
            }
          />
        )}
      />
      {failure === undefined ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
          {failure}
        </Text>
      )}
    </DetailsSection>
  )
}
