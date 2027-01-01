import { EFontWeight, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { CalendarClock } from 'lucide-react-native'
import { StyleSheet, View } from 'react-native'

export const PageHeading = ({ name, scheduleLine }: { name: string; scheduleLine: string }) => {
  const theme = useTheme()
  return (
    <View style={styles.heading}>
      <Text size={ETextRole.Lg} weight={EFontWeight.Semibold} accessibilityRole="header">
        {name}
      </Text>
      <View style={styles.schedule}>
        <Icon icon={CalendarClock} color={theme.mutedForeground} size={14} />
        <Text size={ETextRole.Sm} tone={ETextTone.Muted} style={styles.line}>
          {scheduleLine}
        </Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  heading: {
    gap: space(1),
    paddingHorizontal: space(1),
  },
  schedule: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    paddingHorizontal: space(1),
  },
  line: {
    flexShrink: 1,
  },
})
