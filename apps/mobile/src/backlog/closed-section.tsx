import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { CardRow, ETextTone, Spinner, useTheme } from '@dltech/atlas-ui-native'
import { router } from 'expo-router'
import { Pressable } from 'react-native'

import { EResourceState } from '../settings/api-resource-state'
import { NoteRow } from '../settings/note-row'
import { ActionRow, Section } from '../settings/settings-parts'
import { backlogItemRouteOf } from './backlog-routes'
import { BacklogRow } from './backlog-row'
import type { IBacklogList } from './use-backlog-list'

export const closedToggleLabelOf = ({
  shown,
  total,
}: {
  shown: boolean
  total: number
}): string => {
  if (shown) return 'Hide closed items'
  return total === 1 ? 'Show 1 closed item' : `Show ${total} closed items`
}

const handleOpenItem = (item: BacklogItemSummary) =>
  router.push(backlogItemRouteOf({ projectId: item.projectId, number: item.number }))

export const ClosedSection = ({ backlog }: { backlog: IBacklogList }) => {
  const theme = useTheme()
  const { closed, closedShown, closedState, closedTotal, toggleClosed, reload } = backlog
  if (closedTotal === 0) return null
  const items = closedShown ? (closed ?? []) : []
  return (
    <Section title="Closed">
      <ActionRow
        label={closedToggleLabelOf({ shown: closedShown, total: closedTotal })}
        onPress={toggleClosed}
      />
      {closedShown && closed === null && closedState !== EResourceState.Failed ? (
        <CardRow>
          <Spinner color={theme.primary} size={16} />
        </CardRow>
      ) : null}
      {closedShown && closedState === EResourceState.Failed ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={reload}>
          <NoteRow
            text="The closed items could not be loaded. Tap to try again."
            tone={ETextTone.Destructive}
          />
        </Pressable>
      ) : null}
      {items.map((item) => (
        <BacklogRow key={item.number} item={item} onPress={() => handleOpenItem(item)} />
      ))}
      {closedShown && closed !== null && closed.length < closedTotal ? (
        <NoteRow text={`The ${closed.length} most recently closed of ${closedTotal}.`} />
      ) : null}
    </Section>
  )
}
