import { sessionToOpenOf } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { EFontWeight, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { GitMerge } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

import { backlogItemRouteOf } from '../backlog/backlog-routes'
import { FactoryPartialNote } from './factory-partial-note'
import { handleOpenFactorySession } from './use-factory-run-now'

const handleOpenShipped = (item: BacklogItemSummary) => {
  const sessionId = sessionToOpenOf(item)
  if (sessionId !== undefined) return handleOpenFactorySession(sessionId)
  router.push(backlogItemRouteOf({ projectId: item.projectId, number: item.number }))
}

const ShippedRow = ({ item }: { item: BacklogItemSummary }) => {
  const theme = useTheme()
  const pullRequest = item.pullRequest === null ? null : `#${item.pullRequest.number}`
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        item.title,
        pullRequest === null ? 'shipped' : `shipped in pull request ${item.pullRequest?.number}`,
      ].join(', ')}
      onPress={() => handleOpenShipped(item)}
      style={({ pressed }) => [styles.row, pressed ? { backgroundColor: theme.accent } : null]}
    >
      <Icon icon={GitMerge} color={theme.prMerged} size={16} />
      <Text size={ETextRole.Sm} style={styles.title}>
        {item.title}
      </Text>
      {pullRequest === null ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {pullRequest}
        </Text>
      )}
    </Pressable>
  )
}

export const FactoryShipped = ({
  items,
  since,
  partial = null,
}: {
  items: readonly BacklogItemSummary[]
  since: string | null
  partial?: string | null
}) => {
  if (items.length === 0 && partial === null) return null
  return (
    <View>
      <Text
        size={ETextRole.Sm}
        weight={EFontWeight.Medium}
        accessibilityRole="header"
        style={styles.heading}
      >
        {since === null ? 'Shipped in the last 7 days' : 'Shipped since your last visit'}
      </Text>
      {items.map((item) => (
        <ShippedRow key={item.number} item={item} />
      ))}
      <FactoryPartialNote words={partial} />
    </View>
  )
}

const styles = StyleSheet.create({
  heading: {
    paddingBottom: space(1),
    paddingHorizontal: space(1),
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(3),
    minHeight: 44,
    paddingHorizontal: space(1),
    paddingVertical: space(2),
  },
  title: {
    flex: 1,
  },
})
