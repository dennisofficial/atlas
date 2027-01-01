import { backlogSessionsOf } from '@dltech/atlas-client/backlog'
import { relativeTime } from '@dltech/atlas-client/settings'
import type { BacklogEntryView, BacklogItemView } from '@dltech/atlas-protocol'
import { CardRow, EFontWeight, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { sessionRouteOf } from '../../routines/routine-routes'
import { NavRow, Section } from '../../settings/settings-parts'
import { historyRowsOf, sessionRolesLineOf } from './backlog-item-words'

export const ItemSessions = ({ item }: { item: BacklogItemView }) => {
  const sessions = backlogSessionsOf(item)
  if (sessions.length === 0) return null
  return (
    <Section title="Sessions">
      {sessions.map((session) => (
        <NavRow
          key={session.sessionId}
          label={session.title}
          detail={sessionRolesLineOf(session.roles)}
          onPress={() => router.push(sessionRouteOf({ sessionId: session.sessionId }))}
        />
      ))}
    </Section>
  )
}

export const ItemHistory = ({
  entries,
  now,
}: {
  entries: readonly BacklogEntryView[]
  now: number
}) => {
  if (entries.length === 0) return null
  return (
    <Section title="History">
      {historyRowsOf(entries).map((row) => (
        <CardRow key={row.key}>
          <View style={styles.entry}>
            <Text size={ETextRole.Sm}>
              <Text size={ETextRole.Sm} weight={EFontWeight.Semibold}>
                {row.actor}
              </Text>
              {` ${row.text}`}
            </Text>
            <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
              {relativeTime({ from: row.at, now })}
            </Text>
          </View>
        </CardRow>
      ))}
    </Section>
  )
}

const styles = StyleSheet.create({
  entry: {
    flex: 1,
    gap: space(0.5),
  },
})
