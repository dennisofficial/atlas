import { useIsDark, useTheme } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import { Button, ContextMenu, Host, RNHostView } from '@expo/ui/swift-ui'
import { StyleSheet, View } from 'react-native'

import { archiveMenuItemOf } from './archive-menu-item'
import type { TSessionRowMenuProps } from './session-row-menu-props'

export const SessionRowMenu = ({ archived, onArchive, children }: TSessionRowMenuProps) => {
  const theme = useTheme()
  const dark = useIsDark()
  const item = archiveMenuItemOf(archived)
  return (
    <Host colorScheme={dark ? 'dark' : 'light'} matchContents={{ vertical: true }}>
      <ContextMenu>
        <ContextMenu.Trigger>
          <RNHostView matchContents={{ vertical: true }}>
            <View style={[styles.preview, { backgroundColor: theme.sidebar }]}>{children}</View>
          </RNHostView>
        </ContextMenu.Trigger>
        <ContextMenu.Items>
          <Button label={item.label} systemImage={item.systemImage} onPress={onArchive} />
        </ContextMenu.Items>
      </ContextMenu>
    </Host>
  )
}

const styles = StyleSheet.create({
  preview: {
    borderRadius: radius(0.8),
  },
})
