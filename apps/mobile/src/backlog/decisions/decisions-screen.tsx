import { ETextRole, ETextTone, Spinner, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, Stack } from 'expo-router'
import { CircleAlert, CircleCheck } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { TabScroll } from '../../layout/tab-scroll'
import { useContentWidth } from '../../layout/use-content-width'
import { pushedHeaderOptionsOf } from '../../navigation/header-options'
import { sessionRouteOf } from '../../routines/routine-routes'
import { usePullRefresh } from '../../routines/use-pull-refresh'
import { EResourceState } from '../../settings/api-resource-state'
import { AnsweredNotice } from '../answered-notice'
import { decisionKeyOf } from '../backlog-answer'
import { BacklogEmptyState } from '../backlog-empty-state'
import { backlogItemRouteOf } from '../backlog-routes'
import { DecisionCard } from '../decision-card'
import { useBacklogAnswer } from '../use-backlog-answer'
import { EDecisionsView } from './decisions-view'
import { useDecisions } from './use-decisions'

const handleOpenSession = (sessionId: string) => router.push(sessionRouteOf({ sessionId }))

export const DecisionsScreen = () => {
  const theme = useTheme()
  const barWidth = useContentWidth()
  const { client, items, state, settled, view, reload } = useDecisions()
  const { refreshing, handleRefresh } = usePullRefresh({ settled, reload })
  const answering = useBacklogAnswer({ client, reload })

  const renderBody = () => {
    if (view === EDecisionsView.Failed) {
      return (
        <BacklogEmptyState
          icon={CircleAlert}
          title="We couldn’t load your questions"
          body="Check your connection and try again."
          action="Try again"
          onAction={reload}
        />
      )
    }
    if (view === EDecisionsView.Loading) {
      return (
        <View style={styles.loading}>
          <Spinner color={theme.primary} size={20} />
        </View>
      )
    }
    if (view === EDecisionsView.Empty) {
      return (
        <BacklogEmptyState
          icon={CircleCheck}
          title="Nothing waits for you"
          body="When an agent needs your decision to continue, its question shows here, from every project."
        />
      )
    }
    return items?.map((item) => (
      <DecisionCard
        key={decisionKeyOf(item)}
        item={item}
        context={item.projectName}
        sending={answering.sending.has(decisionKeyOf(item))}
        onAnswer={answering.answer}
        onOpenItem={() =>
          router.push(backlogItemRouteOf({ projectId: item.projectId, number: item.number }))
        }
        onOpenSession={handleOpenSession}
      />
    ))
  }

  return (
    <TabScroll refreshing={refreshing} onRefresh={handleRefresh} avoidsKeyboard>
      <Stack.Screen options={pushedHeaderOptionsOf({ title: 'Decisions', barWidth })} />
      {view === EDecisionsView.List && state === EResourceState.Failed ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={reload}>
          <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
            The questions could not be refreshed. Tap to try again.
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
      {renderBody()}
    </TabScroll>
  )
}

const styles = StyleSheet.create({
  loading: {
    alignItems: 'center',
    paddingVertical: space(8),
  },
})
