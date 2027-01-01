import { backlogGroupsOf, EBacklogGroup } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { ETextRole, ETextTone, Spinner, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { CircleAlert, ListFilter, ListTodo, SearchX } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { sessionRouteOf } from '../routines/routine-routes'
import { EResourceState } from '../settings/api-resource-state'
import { Section } from '../settings/settings-parts'
import { AnsweredNotice } from './answered-notice'
import { decisionKeyOf } from './backlog-answer'
import { backlogEmptyOf, EBacklogEmpty, EBacklogScope } from './backlog-empty-copy'
import { BacklogEmptyState } from './backlog-empty-state'
import { backlogItemRouteOf } from './backlog-routes'
import { BacklogRow } from './backlog-row'
import { openCutOffNoteOf } from './backlog-search'
import { ClosedSection } from './closed-section'
import { DecisionCard } from './decision-card'
import { unlistedDecisionsOf } from './unlisted-decisions'
import { useBacklogAnswer } from './use-backlog-answer'
import type { IBacklogList } from './use-backlog-list'

const handleOpenSession = (sessionId: string) => router.push(sessionRouteOf({ sessionId }))

const handleOpenItem = (item: BacklogItemSummary) =>
  router.push(backlogItemRouteOf({ projectId: item.projectId, number: item.number }))

const EMPTY_ICON = {
  [EBacklogEmpty.FirstRun]: ListTodo,
  [EBacklogEmpty.AllClosed]: ListTodo,
  [EBacklogEmpty.Filtered]: ListFilter,
  [EBacklogEmpty.NoResults]: SearchX,
}

export const BacklogList = ({
  backlog,
  scope,
  filterName,
  onAdd,
  onShowAll,
  onReorder,
  onClearSearch,
  hidesDecisions = false,
  listedAbove = [],
}: {
  backlog: IBacklogList
  scope: EBacklogScope
  filterName?: string | undefined
  onAdd: () => void
  onShowAll?: (() => void) | undefined
  onReorder?: (() => void) | undefined
  onClearSearch?: (() => void) | undefined
  hidesDecisions?: boolean
  listedAbove?: readonly number[]
}) => {
  const theme = useTheme()
  const answering = useBacklogAnswer({ client: backlog.client, reload: backlog.reload })
  const { items, state, reload, search } = backlog

  if (items === null) {
    if (state === EResourceState.Failed) {
      return (
        <BacklogEmptyState
          icon={CircleAlert}
          title="We couldn’t load the backlog"
          body="Check your connection and try again."
          action="Try again"
          onAction={reload}
        />
      )
    }
    return (
      <View style={styles.loading}>
        <Spinner color={theme.primary} size={20} />
      </View>
    )
  }

  const groups = backlogGroupsOf(items)
  const decisions = groups.find(({ group }) => group === EBacklogGroup.Decisions)?.items ?? []
  const open = groups.find(({ group }) => group === EBacklogGroup.Open)?.items ?? []
  const unlisted = hidesDecisions ? [] : unlistedDecisionsOf({ decisions, listedAbove })
  const empty = backlogEmptyOf({
    scope,
    filterName,
    openCount: decisions.length + open.length,
    closedTotal: backlog.closedTotal,
    search,
  })
  const cutOff = openCutOffNoteOf({
    shown: items.length,
    total: backlog.total,
    search,
    searchable: scope !== EBacklogScope.Routine,
  })
  const emptyActions = {
    [EBacklogEmpty.FirstRun]: onAdd,
    [EBacklogEmpty.AllClosed]: onAdd,
    [EBacklogEmpty.Filtered]: onShowAll,
    [EBacklogEmpty.NoResults]: onClearSearch,
  }

  return (
    <View style={styles.list}>
      {state === EResourceState.Failed ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={reload}>
          <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
            The backlog could not be refreshed. Tap to try again.
          </Text>
        </Pressable>
      ) : null}
      {answering.notice === null ? null : (
        <AnsweredNotice
          notice={answering.notice}
          onOpenSession={handleOpenSession}
          onDismiss={answering.dismiss}
        />
      )}
      {unlisted.length === 0 ? null : (
        <View style={styles.decisions}>
          <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.title}>
            {`Needs your decision · ${unlisted.length}`}
          </Text>
          {unlisted.map((item) => (
            <DecisionCard
              key={decisionKeyOf(item)}
              item={item}
              sending={answering.sending.has(decisionKeyOf(item))}
              onAnswer={answering.answer}
              onOpenItem={() => handleOpenItem(item)}
              onOpenSession={handleOpenSession}
            />
          ))}
        </View>
      )}
      {open.length === 0 ? null : (
        <Section
          title={`Open · ${open.length}`}
          accessory={
            onReorder === undefined || search !== '' || open.length < 2 ? undefined : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reorder open items"
                hitSlop={space(3)}
                onPress={onReorder}
              >
                <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
                  Reorder
                </Text>
              </Pressable>
            )
          }
        >
          {open.map((item) => (
            <BacklogRow key={item.number} item={item} onPress={() => handleOpenItem(item)} />
          ))}
        </Section>
      )}
      {cutOff === null ? null : (
        <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.title}>
          {cutOff}
        </Text>
      )}
      {empty === null ? null : (
        <BacklogEmptyState
          icon={EMPTY_ICON[empty.kind]}
          title={empty.title}
          body={empty.body}
          action={empty.action}
          onAction={emptyActions[empty.kind]}
        />
      )}
      <ClosedSection backlog={backlog} searchable={scope !== EBacklogScope.Routine} />
    </View>
  )
}

const styles = StyleSheet.create({
  list: {
    gap: space(6),
  },
  loading: {
    alignItems: 'center',
    paddingVertical: space(8),
  },
  decisions: {
    gap: space(3),
  },
  title: {
    paddingHorizontal: space(1),
  },
})
