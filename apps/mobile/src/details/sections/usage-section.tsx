import type { SandboxCompute, SpendTally } from '@dltech/atlas-core'
import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { usageSummaryOf } from '@dltech/atlas-session-details'
import { StyleSheet, View } from 'react-native'

import { useNowEvery } from '../primitives/use-now-every'
import { type TUsageStat, usageLinesOf, usageTickOf } from './usage-model'
import { useSessionStartedAt } from './use-session-started-at'

const UsageStat = ({ stat }: { stat: TUsageStat }) => (
  <Text size={ETextRole.Xs} numberOfLines={1} style={styles.stat}>
    {stat.value}
    <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
      {` ${stat.unit}`}
    </Text>
  </Text>
)

export const UsageSection = ({
  sessionId,
  spend,
  compute,
}: {
  sessionId: string
  spend: SpendTally | null
  compute: SandboxCompute | undefined
}) => {
  const startedAt = useSessionStartedAt(sessionId)
  const now = useNowEvery(usageTickOf({ compute, startedAt }))
  const summary = usageSummaryOf({ spend, compute, startedAt, now })
  if (summary === null) return null
  return (
    <View style={styles.summary}>
      {usageLinesOf(summary).map((line) => (
        <View key={line.start[0]?.unit ?? line.end?.unit} style={styles.line}>
          <View style={styles.start}>
            {line.start.map((stat) => (
              <UsageStat key={stat.unit} stat={stat} />
            ))}
          </View>
          {line.end === null ? null : <UsageStat stat={line.end} />}
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  summary: {
    gap: space(1),
  },
  line: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: space(3),
    justifyContent: 'space-between',
  },
  start: {
    columnGap: space(2.5),
    flexDirection: 'row',
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  stat: {
    fontVariant: ['tabular-nums'],
  },
})
