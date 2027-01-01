import { EFontWeight, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { Circle, CircleCheck } from 'lucide-react-native'
import { Pressable, StyleSheet, View } from 'react-native'

export const RECOMMENDED_LABEL = 'Recommended'

const DecisionOption = ({
  label,
  recommended,
  selected,
  onPress,
}: {
  label: string
  recommended: boolean
  selected: boolean
  onPress: () => void
}) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={recommended ? `${label}, ${RECOMMENDED_LABEL.toLowerCase()}` : label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        { borderColor: selected ? theme.foreground : theme.border },
        selected || pressed ? { backgroundColor: theme.accent } : null,
      ]}
    >
      <Icon
        icon={selected ? CircleCheck : Circle}
        color={selected ? theme.foreground : theme.mutedForeground}
        size={18}
      />
      <View style={styles.copy}>
        <Text size={ETextRole.Sm}>{label}</Text>
        {recommended ? (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} weight={EFontWeight.Medium}>
            {RECOMMENDED_LABEL}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}

export const DecisionOptions = ({
  options,
  recommended,
  selected,
  onSelect,
}: {
  options: readonly string[]
  recommended: string
  selected: string | null
  onSelect: (option: string | null) => void
}) => (
  <View accessibilityRole="radiogroup" style={styles.options}>
    {options.map((option) => (
      <DecisionOption
        key={option}
        label={option}
        recommended={option === recommended}
        selected={option === selected}
        onPress={() => onSelect(option === selected ? null : option)}
      />
    ))}
  </View>
)

const styles = StyleSheet.create({
  options: {
    gap: space(2),
  },
  option: {
    alignItems: 'center',
    borderRadius: radius(1),
    borderWidth: 1,
    flexDirection: 'row',
    gap: space(3),
    minHeight: 44,
    paddingHorizontal: space(3),
    paddingVertical: space(2.5),
  },
  copy: {
    flexShrink: 1,
    gap: space(0.5),
  },
})
