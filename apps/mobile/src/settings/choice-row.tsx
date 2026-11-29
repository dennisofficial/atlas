import { CardRow, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { Pressable, StyleSheet } from 'react-native'

import type { IChoiceRowProps } from './choice-row-props'
import { RowCopy } from './row-copy'

export const ChoiceRow = <T,>({ label, detail, value, options, onChange }: IChoiceRowProps<T>) => {
  const index = options.findIndex((option) => option.value === value)
  const current = index === -1 ? undefined : options[index]

  const handlePress = () => {
    if (options.length === 0) return
    const next = options[(index + 1) % options.length]
    if (next !== undefined) onChange(next.value)
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${current?.label ?? 'None'}`}
      onPress={handlePress}
    >
      <CardRow>
        <RowCopy label={label} detail={detail} />
        <Text size={ETextRole.Base} tone={ETextTone.Muted} numberOfLines={1} style={styles.value}>
          {current?.label ?? 'None'}
        </Text>
      </CardRow>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  value: {
    flexShrink: 0,
    maxWidth: '45%',
    textAlign: 'right',
  },
})
