import { useIsDark, useTheme } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import { Button, ContextMenu, Host, RNHostView } from '@expo/ui/swift-ui'
import { StyleSheet, View } from 'react-native'

import type { TRoutineRowMenuProps } from './routine-row-menu-props'

export const RoutineRowMenu = ({
  enabled,
  onRunNow,
  onToggleEnabled,
  children,
}: TRoutineRowMenuProps) => {
  const theme = useTheme()
  const dark = useIsDark()
  return (
    <Host colorScheme={dark ? 'dark' : 'light'} matchContents={{ vertical: true }}>
      <ContextMenu>
        <ContextMenu.Trigger>
          <RNHostView matchContents={{ vertical: true }}>
            <View style={[styles.preview, { backgroundColor: theme.card }]}>{children}</View>
          </RNHostView>
        </ContextMenu.Trigger>
        <ContextMenu.Items>
          <Button label="Run now" systemImage="play.fill" onPress={onRunNow} />
          {enabled ? (
            <Button label="Pause" systemImage="pause.fill" onPress={onToggleEnabled} />
          ) : (
            <Button label="Resume" systemImage="play.circle" onPress={onToggleEnabled} />
          )}
        </ContextMenu.Items>
      </ContextMenu>
    </Host>
  )
}

const styles = StyleSheet.create({
  preview: {
    borderRadius: radius(1.4),
  },
})
