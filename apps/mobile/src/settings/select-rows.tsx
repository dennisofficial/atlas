import {
  CardRow,
  ETextRole,
  ETextTone,
  Icon,
  Separator,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { Check } from 'lucide-react-native'
import { Fragment } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

export type ISelectOption = { value: string; label: string; detail?: string | undefined }

export const SelectRows = ({
  label,
  value,
  options,
  onChange,
  stacked = false,
}: {
  label: string
  value: string
  options: readonly ISelectOption[]
  onChange: (value: string) => void
  stacked?: boolean
}) => {
  const theme = useTheme()
  const copy = (option: ISelectOption) =>
    stacked ? (
      <View style={styles.stack}>
        <Text size={ETextRole.Base}>{option.label}</Text>
        {option.detail === undefined ? null : (
          <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
            {option.detail}
          </Text>
        )}
      </View>
    ) : (
      <>
        <Text size={ETextRole.Base} style={styles.copy}>
          {option.label}
        </Text>
        {option.detail === undefined ? null : (
          <Text size={ETextRole.Base} tone={ETextTone.Muted}>
            {option.detail}
          </Text>
        )}
      </>
    )
  return (
    <View>
      {options.map((option, index) => {
        const selected = option.value === value
        const handlePress = () => onChange(option.value)
        return (
          <Fragment key={option.value}>
            {index > 0 ? <Separator /> : null}
            <Pressable
              accessibilityRole="radio"
              accessibilityLabel={`${label}: ${option.label}${option.detail === undefined ? '' : `, ${option.detail}`}`}
              accessibilityState={{ selected }}
              onPress={handlePress}
            >
              <CardRow>
                {copy(option)}
                <View style={styles.check}>
                  {selected ? <Icon icon={Check} color={theme.foreground} size={18} /> : null}
                </View>
              </CardRow>
            </Pressable>
          </Fragment>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  copy: {
    flex: 1,
  },
  stack: {
    flex: 1,
    gap: 2,
  },
  check: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 20,
  },
})
