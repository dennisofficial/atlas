import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { CardRow, ETextTone, Spinner, useTheme } from '@dltech/atlas-ui-native'
import { router } from 'expo-router'
import { Pressable } from 'react-native'

import { EResourceState } from '../settings/api-resource-state'
import { NoteRow } from '../settings/note-row'
import { ActionRow, Section } from '../settings/settings-parts'
import { backlogItemRouteOf } from './backlog-routes'
import { BacklogRow } from './backlog-row'
import { closedCutOffNoteOf } from './backlog-search'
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

export const ClosedSection = ({
  backlog,
  searchable,
}: {
  backlog: IBacklogList
  searchable: boolean
}) => {
  const theme = useTheme()
  const { closed, closedShown, closedState, closedTotal, toggleClosed, reload, search } = backlog
  if (closedTotal === 0) return null
  const items = closedShown ? (closed ?? []) : []
  const cutOff =
    closed === null
      ? null
      : closedCutOffNoteOf({ shown: closed.length, total: closedTotal, search, searchable })
  return (
    <Section title={search === '' ? 'Closed' : `Closed · ${closedTotal}`}>
      {search === '' ? (
        <ActionRow
          label={closedToggleLabelOf({ shown: closedShown, total: closedTotal })}
          onPress={toggleClosed}
        />
      ) : null}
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
      {closedShown && cutOff !== null ? <NoteRow text={cutOff} /> : null}
    </Section>
  )
}
