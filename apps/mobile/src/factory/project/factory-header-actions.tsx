import { Button, EButtonSize, EButtonVariant } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { type NativeStackHeaderItem, Stack } from 'expo-router'
import { History, SlidersHorizontal } from 'lucide-react-native'
import { Platform, StyleSheet, View } from 'react-native'

export const FACTORY_RUNS_LABEL = 'Factory runs'
export const FACTORY_SETTINGS_LABEL = 'Factory settings'

const factoryHeaderItemsOf = ({
  shown,
  onRuns,
  onSettings,
}: {
  shown: boolean
  onRuns: () => void
  onSettings: () => void
}): NativeStackHeaderItem[] => {
  if (!shown) return []
  return [
    {
      type: 'button',
      label: FACTORY_RUNS_LABEL,
      accessibilityLabel: FACTORY_RUNS_LABEL,
      icon: { type: 'sfSymbol', name: 'clock.arrow.circlepath' },
      onPress: onRuns,
    },
    {
      type: 'button',
      label: FACTORY_SETTINGS_LABEL,
      accessibilityLabel: FACTORY_SETTINGS_LABEL,
      icon: { type: 'sfSymbol', name: 'slider.horizontal.3' },
      onPress: onSettings,
    },
  ]
}

export const FactoryHeaderActions = ({
  shown,
  onRuns,
  onSettings,
}: {
  shown: boolean
  onRuns: () => void
  onSettings: () => void
}) => (
  <Stack.Screen
    options={
      Platform.OS === 'ios'
        ? {
            unstable_headerRightItems: () => factoryHeaderItemsOf({ shown, onRuns, onSettings }),
          }
        : {
            headerRight: () =>
              !shown ? null : (
                <View style={styles.actions}>
                  <Button
                    label={FACTORY_RUNS_LABEL}
                    icon={History}
                    variant={EButtonVariant.Ghost}
                    size={EButtonSize.IconSm}
                    onPress={onRuns}
                  />
                  <Button
                    label={FACTORY_SETTINGS_LABEL}
                    icon={SlidersHorizontal}
                    variant={EButtonVariant.Ghost}
                    size={EButtonSize.IconSm}
                    onPress={onSettings}
                  />
                </View>
              ),
          }
    }
  />
)

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    gap: space(1),
  },
})
