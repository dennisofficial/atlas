import {
  CardRow,
  EFontFamily,
  ETextRole,
  ETextTone,
  Icon,
  Input,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { Check } from 'lucide-react-native'
import { Platform, Pressable, StyleSheet, View } from 'react-native'

export const PickerRow = ({
  label,
  detail,
  selected,
  mono = false,
  middleEllipsis = false,
  onPress,
}: {
  label: string
  detail?: string
  selected: boolean
  mono?: boolean
  middleEllipsis?: boolean
  onPress: () => void
}) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail === undefined ? label : `${label}, ${detail}`}
      accessibilityState={{ selected }}
      onPress={onPress}
    >
      <CardRow>
        <View style={styles.copy}>
          <Text
            size={ETextRole.Base}
            family={mono ? EFontFamily.Mono : EFontFamily.Sans}
            numberOfLines={1}
            ellipsizeMode={middleEllipsis ? 'middle' : 'tail'}
          >
            {label}
          </Text>
          {detail === undefined ? null : (
            <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
              {detail}
            </Text>
          )}
        </View>
        <View style={styles.check}>
          {selected ? <Icon icon={Check} color={theme.primary} size={18} /> : null}
        </View>
      </CardRow>
    </Pressable>
  )
}

export const PickerSearchField = ({
  value,
  placeholder,
  onChange,
}: {
  value: string
  placeholder: string
  onChange: (value: string) => void
}) =>
  Platform.OS === 'ios' ? null : (
    <Input
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      accessibilityLabel={placeholder}
      autoCapitalize="none"
      autoCorrect={false}
    />
  )

const styles = StyleSheet.create({
  copy: {
    flexShrink: 1,
    gap: space(0.5),
  },
  check: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 20,
  },
})
