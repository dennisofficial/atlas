import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import { router } from 'expo-router'
import { Platform } from 'react-native'

const handleClose = () => router.back()

export const modalCancelOptionsOf = ({ disabled }: { disabled: boolean }) =>
  Platform.OS === 'ios'
    ? {
        unstable_headerLeftItems: () => [
          {
            type: 'button' as const,
            label: 'Cancel',
            accessibilityLabel: 'Cancel',
            icon: { type: 'sfSymbol' as const, name: 'xmark' as const },
            onPress: handleClose,
            disabled,
          },
        ],
      }
    : {
        headerLeft: () => (
          <Button
            label="Cancel"
            variant={EButtonVariant.Ghost}
            size={EButtonSize.Sm}
            disabled={disabled}
            onPress={handleClose}
          />
        ),
      }
