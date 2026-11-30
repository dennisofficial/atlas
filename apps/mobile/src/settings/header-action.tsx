import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import { Stack } from 'expo-router'
import { Platform } from 'react-native'

export type THeaderActionSymbol = 'plus' | 'checkmark' | 'pencil'

export const HeaderAction = ({
  label,
  symbol,
  accessibilityLabel = label,
  onPress,
  disabled = false,
}: {
  label: string
  symbol: THeaderActionSymbol
  accessibilityLabel?: string
  onPress: () => void
  disabled?: boolean
}) => (
  <Stack.Screen
    options={
      Platform.OS === 'ios'
        ? {
            unstable_headerRightItems: () => [
              {
                type: 'button',
                label,
                accessibilityLabel,
                icon: { type: 'sfSymbol', name: symbol },
                onPress,
                disabled,
              },
            ],
          }
        : {
            headerRight: () => (
              <Button
                label={label}
                onPress={onPress}
                disabled={disabled}
                variant={EButtonVariant.Ghost}
                size={EButtonSize.Sm}
              />
            ),
          }
    }
  />
)
