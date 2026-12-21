import { ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { Clock } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

const POLLED_ICON_SIZE = 12

export const PolledTag = () => {
  const theme = useTheme()
  return (
    <View accessibilityLabel="PR changes can take up to 5 min to appear" style={styles.tag}>
      <Icon icon={Clock} color={theme.mutedForeground} size={POLLED_ICON_SIZE} />
      <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
        Polled
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  tag: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 3,
  },
})
