import { ETextRole, ETextTone, Spinner, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

export const DetailsLoading = ({ text }: { text: string }) => {
  const theme = useTheme()
  return (
    <View style={styles.row} accessibilityRole="progressbar" accessibilityLabel={text}>
      <Spinner color={theme.mutedForeground} size={14} />
      <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
        {text}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
})
