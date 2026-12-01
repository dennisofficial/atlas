import type { PodUsage, PodUsageRow } from '@dltech/atlas-session-details'
import { ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { TriangleAlert, Zap } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { PodSparkline } from './pod-sparkline'

const LABEL_WIDTH = 36

const UsageRow = ({
  row,
  sampling,
  onPress,
  menu,
}: {
  row: PodUsageRow
  sampling: boolean
  onPress?: (() => void) | undefined
  menu?: ReactNode
}) => {
  const body = (
    <>
      <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.label}>
        {row.label}
      </Text>
      <Text size={ETextRole.Xs} numberOfLines={1} style={styles.value}>
        {row.value}
      </Text>
      {sampling && row.percents.length > 0 ? <PodSparkline percents={row.percents} /> : null}
      {menu}
    </>
  )
  if (onPress === undefined) return <View style={styles.row}>{body}</View>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${row.label}, ${row.value}. Change disk size`}
      onPress={onPress}
      style={styles.row}
    >
      {body}
    </Pressable>
  )
}

const Signal = ({
  icon,
  text,
  tone,
}: {
  icon: typeof Zap
  text: string
  tone: ETextTone.Warning | ETextTone.Destructive
}) => {
  const theme = useTheme()
  return (
    <View style={styles.signal}>
      <Icon
        icon={icon}
        size={12}
        color={tone === ETextTone.Warning ? theme.warning : theme.destructive}
      />
      <Text size={ETextRole.Xs} tone={tone}>
        {text}
      </Text>
    </View>
  )
}

export const PodUsageView = ({
  usage,
  onPressDisk,
  diskMenu,
}: {
  usage: PodUsage
  onPressDisk: (() => void) | undefined
  diskMenu?: ReactNode
}) => (
  <View style={styles.usage}>
    {usage.sampling ? null : (
      <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
        {usage.idleText}
      </Text>
    )}
    {usage.rows.map((row) => (
      <UsageRow
        key={row.key}
        row={row}
        sampling={usage.sampling}
        onPress={row.key === 'disk' ? onPressDisk : undefined}
        menu={row.key === 'disk' ? diskMenu : undefined}
      />
    ))}
    {usage.throttled ? <Signal icon={Zap} text="Throttled" tone={ETextTone.Warning} /> : null}
    {usage.oomLabel === null ? null : (
      <Signal icon={TriangleAlert} text={usage.oomLabel} tone={ETextTone.Destructive} />
    )}
  </View>
)

const styles = StyleSheet.create({
  usage: {
    gap: space(1),
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    minHeight: 22,
  },
  label: {
    width: LABEL_WIDTH,
  },
  value: {
    flex: 1,
    fontVariant: ['tabular-nums'],
  },
  signal: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(1),
  },
})
