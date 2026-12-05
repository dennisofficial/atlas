import { ETextRole, ETextTone, Input, Text } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import type { ComponentProps } from 'react'
import { StyleSheet, View } from 'react-native'

export const FieldRow = ({
  label,
  description,
  hint,
  error,
  ...input
}: { label: string; description?: string; hint?: string; error?: string } & Omit<
  ComponentProps<typeof Input>,
  'accessibilityLabel'
>) => (
  <View style={styles.row}>
    <Text
      size={description === undefined ? ETextRole.Sm : ETextRole.Base}
      tone={description === undefined ? ETextTone.Muted : ETextTone.Foreground}
    >
      {label}
    </Text>
    {description === undefined ? null : (
      <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
        {description}
      </Text>
    )}
    <Input accessibilityLabel={label} accessibilityHint={error} {...input} />
    {error === undefined ? null : (
      <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
        {error}
      </Text>
    )}
    {hint === undefined ? null : (
      <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
        {hint}
      </Text>
    )}
  </View>
)

const styles = StyleSheet.create({
  row: {
    gap: space(1.5),
    padding: space(4),
  },
})
