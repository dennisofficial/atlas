import { EFontWeight, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

export const SettingsStack = ({
  title,
  description,
  accessory,
  children,
}: {
  title: string
  description?: string
  accessory?: ReactNode
  children: ReactNode
}) => (
  <View style={styles.stack}>
    <View style={styles.heading}>
      <View style={styles.titleRow}>
        <Text size={ETextRole.Lg} weight={EFontWeight.Semibold} accessibilityRole="header">
          {title}
        </Text>
        {accessory}
      </View>
      {description === undefined ? null : (
        <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
          {description}
        </Text>
      )}
    </View>
    {children}
  </View>
)

const styles = StyleSheet.create({
  stack: {
    gap: space(6),
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  heading: {
    gap: space(1),
    paddingHorizontal: space(1),
  },
})
