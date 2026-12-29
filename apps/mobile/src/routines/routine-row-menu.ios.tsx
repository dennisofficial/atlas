import { useIsDark, useTheme } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import { Button, ContextMenu, Divider, Host, RNHostView } from '@expo/ui/swift-ui'
import type { ComponentProps } from 'react'
import { StyleSheet, View } from 'react-native'

import type { TRoutineRowMenuProps } from './routine-row-menu-props'

const DESTRUCTIVE: ComponentProps<typeof Button>['role'] = 'destructive'

export const RoutineRowMenu = ({
  enabled,
  finished,
  onEdit,
  onRunNow,
  onToggleEnabled,
  onDelete,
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
          <Button label="Edit" systemImage="pencil" onPress={onEdit} />
          <Button label="Run now" systemImage="play.fill" onPress={onRunNow} />
          {enabled && !finished ? (
            <Button label="Pause" systemImage="pause.fill" onPress={onToggleEnabled} />
          ) : null}
          {!enabled && !finished ? (
            <Button label="Resume" systemImage="play.circle" onPress={onToggleEnabled} />
          ) : null}
          <Divider />
          <Button label="Delete" systemImage="trash" role={DESTRUCTIVE} onPress={onDelete} />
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
