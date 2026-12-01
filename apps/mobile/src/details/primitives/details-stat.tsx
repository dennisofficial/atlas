import { EFontWeight, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

export const DetailsStat = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.cell} accessible accessibilityLabel={`${label}, ${value}`}>
    <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
      {label}
    </Text>
    <Text size={ETextRole.Sm} weight={EFontWeight.Medium} numberOfLines={1}>
      {value}
    </Text>
  </View>
)

export const DetailsStats = ({ children }: { children: React.ReactNode }) => (
  <View style={styles.grid}>{children}</View>
)

const styles = StyleSheet.create({
  grid: {
    columnGap: space(3),
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: space(2),
  },
  cell: {
    flexBasis: '30%',
    flexGrow: 1,
    minWidth: 80,
  },
})
