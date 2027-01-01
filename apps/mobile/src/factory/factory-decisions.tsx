import { decisionsWaitingWordsOf } from '@dltech/atlas-client/factory'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import {
  CardList,
  CardRow,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { ChevronRight, CircleHelp } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { AnsweredNotice } from '../backlog/answered-notice'
import { decisionKeyOf } from '../backlog/backlog-answer'
import { backlogItemRouteOf } from '../backlog/backlog-routes'
import { DecisionCard } from '../backlog/decision-card'
import { useBacklogAnswer } from '../backlog/use-backlog-answer'
import { useBacklogClient } from '../backlog/use-backlog-client'
import { sessionRouteOf } from '../routines/routine-routes'
import { FactoryPartialNote } from './factory-partial-note'

export type TFactoryDecision = BacklogItemSummary & { projectName?: string | undefined }

const handleOpenSession = (sessionId: string) => router.push(sessionRouteOf({ sessionId }))

const contextOf = (item: TFactoryDecision): string =>
  [item.projectName, item.routineName]
    .filter((part) => part !== undefined && part !== null)
    .join(' · ')

export const FactoryDecisions = ({
  items,
  total = items.length,
  partial = null,
  showsProject = false,
  opensFirst = false,
  reload,
}: {
  items: readonly TFactoryDecision[]
  total?: number
  partial?: string | null
  showsProject?: boolean
  opensFirst?: boolean
  reload: () => void
}) => {
  const theme = useTheme()
  const client = useBacklogClient()
  const answering = useBacklogAnswer({ client, reload })
  const [opened, setOpened] = useState<string | null>(null)
  const first = opensFirst ? items[0] : undefined
  const active = items.find((item) => decisionKeyOf(item) === opened) ?? first
  const activeKey = active === undefined ? null : decisionKeyOf(active)

  if (total === 0 && partial === null && answering.notice === null) return null

  const renderItem = (item: TFactoryDecision) => {
    const key = decisionKeyOf(item)
    if (key === activeKey) {
      return (
        <DecisionCard
          key={key}
          flat
          item={item}
          context={showsProject ? item.projectName : undefined}
          sending={answering.sending.has(key)}
          onAnswer={answering.answer}
          onOpenItem={() =>
            router.push(backlogItemRouteOf({ projectId: item.projectId, number: item.number }))
          }
          onOpenSession={handleOpenSession}
        />
      )
    }
    const question = item.decision?.question ?? item.title
    const context = showsProject ? contextOf(item) : ''
    return (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityLabel={[context, question].filter((part) => part !== '').join('. ')}
        accessibilityHint="Shows the answer options"
        accessibilityState={{ expanded: false }}
        onPress={() => setOpened(key)}
      >
        <CardRow>
          <View style={styles.copy}>
            {context === '' ? null : (
              <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
                {context}
              </Text>
            )}
            <Text size={ETextRole.Sm} weight={EFontWeight.Medium}>
              {question}
            </Text>
          </View>
          <Icon icon={ChevronRight} color={theme.mutedForeground} size={16} />
        </CardRow>
      </Pressable>
    )
  }

  return (
    <View style={styles.section}>
      {total === 0 ? null : (
        <View style={styles.heading} accessible accessibilityRole="header">
          <Icon icon={CircleHelp} color={theme.warning} size={18} />
          <Text size={ETextRole.Base} weight={EFontWeight.Semibold} style={styles.headingText}>
            {showsProject ? `Waiting for you · ${total}` : decisionsWaitingWordsOf(total)}
          </Text>
        </View>
      )}
      {answering.notice === null ? null : (
        <AnsweredNotice
          notice={answering.notice}
          onOpenSession={handleOpenSession}
          onDismiss={answering.dismiss}
        />
      )}
      {items.length === 0 ? null : <CardList>{items.map(renderItem)}</CardList>}
      <FactoryPartialNote words={partial} />
    </View>
  )
}

const styles = StyleSheet.create({
  section: {
    gap: space(3),
  },
  heading: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    paddingHorizontal: space(1),
  },
  headingText: {
    flexShrink: 1,
  },
  copy: {
    flex: 1,
    gap: space(0.5),
  },
})
