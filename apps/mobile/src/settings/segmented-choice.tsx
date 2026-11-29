import { CardRow, EFontWeight, ETextRole, Text, useTheme } from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { Pressable, StyleSheet, View } from 'react-native'

import type { ISegmentedChoiceProps } from './segmented-choice-props'

export const SegmentedChoice = ({ label, value, options, onChange }: ISegmentedChoiceProps) => {
  const theme = useTheme()
  return (
    <CardRow>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={[styles.track, { backgroundColor: theme.muted }]}
      >
        {options.map((option) => {
          const selected = option.value === value
          const handlePress = () => onChange(option.value)
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              onPress={handlePress}
              style={[styles.segment, selected ? { backgroundColor: theme.background } : null]}
            >
              <Text
                size={ETextRole.Sm}
                weight={selected ? EFontWeight.Medium : EFontWeight.Regular}
                numberOfLines={1}
              >
                {option.label}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </CardRow>
  )
}

const styles = StyleSheet.create({
  track: {
    borderRadius: radius(0.8),
    flex: 1,
    flexDirection: 'row',
    gap: space(0.5),
    padding: space(0.5),
  },
  segment: {
    alignItems: 'center',
    borderRadius: radius(0.6),
    flex: 1,
    justifyContent: 'center',
    minHeight: 32,
  },
})
