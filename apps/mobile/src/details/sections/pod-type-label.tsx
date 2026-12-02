import { sandboxTypeLabelOf } from '@dltech/atlas-client/settings'
import { ESandboxType } from '@dltech/atlas-core'
import { ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Flame } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

export const PodTypeLabel = ({ type }: { type: ESandboxType }) => {
  const theme = useTheme()
  return (
    <View style={styles.row}>
      {type === ESandboxType.Performance ? (
        <Flame
          size={12}
          strokeWidth={2}
          color={theme.mutedForeground}
          fill={theme.mutedForeground}
        />
      ) : null}
      <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
        {sandboxTypeLabelOf(type)}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(0.5),
  },
})
