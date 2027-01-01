import { useIsDark, useTheme } from '@dltech/atlas-ui-native'
import { Button, Host, Image, Menu } from '@expo/ui/swift-ui'
import {
  accessibilityLabel,
  buttonStyle,
  contentShape,
  frame,
  menuIndicator,
  shapes,
} from '@expo/ui/swift-ui/modifiers'
import type { ComponentProps } from 'react'
import { StyleSheet, View } from 'react-native'

import type { TRoutineKpiMenuProps } from './routine-kpi-menu-props'

const DESTRUCTIVE: ComponentProps<typeof Button>['role'] = 'destructive'
const WIDTH = 28
const HEIGHT = 44

export const RoutineKpiMenu = ({ label, onRemove }: TRoutineKpiMenuProps) => {
  const theme = useTheme()
  const dark = useIsDark()
  const trigger = (
    <Image
      systemName="ellipsis"
      size={16}
      color={theme.mutedForeground}
      modifiers={[
        frame({ width: WIDTH, height: HEIGHT, alignment: 'trailing' }),
        contentShape(shapes.rectangle()),
      ]}
    />
  )
  return (
    <View style={styles.box}>
      <Host colorScheme={dark ? 'dark' : 'light'} alignment="center" style={styles.fill}>
        <Menu
          label={trigger}
          modifiers={[
            accessibilityLabel(`Actions for ${label}`),
            buttonStyle('plain'),
            menuIndicator('hidden'),
          ]}
        >
          <Button label="Remove" systemImage="trash" role={DESTRUCTIVE} onPress={onRemove} />
        </Menu>
      </Host>
    </View>
  )
}

const styles = StyleSheet.create({
  box: {
    height: HEIGHT,
    width: WIDTH,
  },
  fill: {
    flex: 1,
  },
})
