import { space } from '@dltech/atlas-ui/tokens'
import { EFontWeight, ETextRole, ETextTone, Spinner, Text, useTheme } from '@dltech/atlas-ui-native'
import { StyleSheet, View } from 'react-native'

export const WorkingFooter = () => {
  const theme = useTheme()
  return (
    <View style={styles.working}>
      <Spinner color={theme.mutedForeground} />
      <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
        Working…
      </Text>
    </View>
  )
}

export const EmptyTranscript = () => (
  <View style={styles.empty}>
    <Text size={ETextRole.Sm} weight={EFontWeight.Medium}>
      Nothing here yet
    </Text>
    <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
      Send a message to start.
    </Text>
  </View>
)

const styles = StyleSheet.create({
  empty: {
    alignItems: 'center',
    flex: 1,
    gap: space(1),
    justifyContent: 'center',
    padding: space(6),
  },
  working: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    paddingVertical: space(3),
  },
})
