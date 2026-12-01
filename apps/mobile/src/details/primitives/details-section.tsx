import { EFontWeight, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

export const DetailsSection = ({
  title,
  trailing,
  children,
}: {
  title: string
  trailing?: ReactNode
  children: ReactNode
}) => (
  <View style={styles.section}>
    <View style={styles.head}>
      <Text
        size={ETextRole.Xs}
        tone={ETextTone.Muted}
        weight={EFontWeight.Semibold}
        accessibilityRole="header"
        numberOfLines={1}
        style={styles.title}
      >
        {title}
      </Text>
      {trailing}
    </View>
    <View style={styles.body}>{children}</View>
  </View>
)

const styles = StyleSheet.create({
  section: {
    gap: space(1.5),
  },
  head: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space(3),
  },
  title: {
    flexShrink: 1,
  },
  body: {
    gap: space(0.5),
  },
})
