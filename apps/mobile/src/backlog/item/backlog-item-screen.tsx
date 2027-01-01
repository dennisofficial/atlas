import { EBacklogState } from '@dltech/atlas-core'
import { EFontWeight, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, Stack } from 'expo-router'
import { Pressable, StyleSheet } from 'react-native'

import { TabScroll } from '../../layout/tab-scroll'
import { useContentWidth } from '../../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../../navigation/header-options'
import { sessionRouteOf } from '../../routines/routine-routes'
import { usePullRefresh } from '../../routines/use-pull-refresh'
import { EResourceState } from '../../settings/api-resource-state'
import { HeaderAction } from '../../settings/header-action'
import { StatusRows } from '../../settings/settings-parts'
import { AnsweredNotice } from '../answered-notice'
import { decisionKeyOf } from '../backlog-answer'
import { editBacklogItemRouteOf } from '../backlog-routes'
import { DecisionCard } from '../decision-card'
import { useBacklogAnswer } from '../use-backlog-answer'
import { ItemActions } from './item-actions'
import { ItemFacts } from './item-facts'
import { ItemHistory, ItemSessions } from './item-sessions'
import { ItemTextSections } from './item-text-sections'
import { useBacklogItem } from './use-backlog-item'

const handleOpenSession = (sessionId: string) => router.push(sessionRouteOf({ sessionId }))

export const BacklogItemScreen = ({
  projectId,
  number,
}: {
  projectId: string
  number: number | undefined
}) => {
  const barWidth = useContentWidth()
  const { client, data, state, settled, reload } = useBacklogItem({ projectId, number })
  const { refreshing, handleRefresh } = usePullRefresh({ settled, reload })
  const answering = useBacklogAnswer({ client, reload })
  const item = data?.item ?? null
  const now = Date.now()

  const handleEdit = () => {
    if (number !== undefined) router.push(editBacklogItemRouteOf({ projectId, number }))
  }

  return (
    <TabScroll refreshing={refreshing} onRefresh={handleRefresh} avoidsKeyboard>
      <Stack.Screen
        options={pushedHeaderOptionsOf({
          title: number === undefined ? 'Backlog item' : `#${number}`,
          barWidth,
          buttons: item === null ? 1 : 2,
        })}
      />
      {item === null ? null : (
        <HeaderAction
          label="Edit"
          symbol="pencil"
          accessibilityLabel="Edit item"
          onPress={handleEdit}
        />
      )}
      {item === null ? (
        <StatusRows state={state} onRetry={reload} failure="This item could not be loaded." />
      ) : (
        <>
          {state === EResourceState.Failed ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={reload}>
              <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
                This item could not be refreshed. Tap to try again.
              </Text>
            </Pressable>
          ) : null}
          <Text
            size={ETextRole.Lg}
            weight={EFontWeight.Semibold}
            accessibilityRole="header"
            selectable
            style={styles.title}
          >
            {item.title}
          </Text>
          {answering.notice === null ? null : (
            <AnsweredNotice
              notice={answering.notice}
              onOpenSession={handleOpenSession}
              onDismiss={answering.dismiss}
            />
          )}
          {item.state !== EBacklogState.NeedsDecision ? null : (
            <DecisionCard
              key={decisionKeyOf(item)}
              item={item}
              sending={answering.sending.has(decisionKeyOf(item))}
              onAnswer={answering.answer}
              onOpenSession={handleOpenSession}
            />
          )}
          <ItemFacts item={item} />
          <ItemActions item={item} client={client} reload={reload} />
          <ItemTextSections item={item} />
          <ItemSessions item={item} />
          <ItemHistory entries={data?.entries ?? []} now={now} />
        </>
      )}
    </TabScroll>
  )
}

const styles = StyleSheet.create({
  title: {
    paddingHorizontal: space(1),
  },
})
