import { CardRow, EFontFamily, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

export const FactRow = ({
  label,
  value,
  detail,
  mono = false,
  trailing,
}: {
  label: string
  value?: string
  detail?: string
  mono?: boolean
  trailing?: ReactNode
}) => (
  <CardRow>
    <Text size={ETextRole.Base}>{label}</Text>
    <View style={styles.value}>
      {value === undefined ? null : (
        <Text
          size={ETextRole.Base}
          tone={ETextTone.Muted}
          family={mono ? EFontFamily.Mono : EFontFamily.Sans}
          style={styles.text}
        >
          {value}
        </Text>
      )}
      {detail === undefined || detail === '' ? null : (
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.text}>
          {detail}
        </Text>
      )}
      {trailing}
    </View>
  </CardRow>
)

const styles = StyleSheet.create({
  value: {
    alignItems: 'flex-end',
    flexShrink: 1,
    gap: space(0.5),
  },
  text: {
    textAlign: 'right',
  },
})
