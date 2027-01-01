import { useIsDark, useTheme } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import { Button, ContextMenu, Host, RNHostView } from '@expo/ui/swift-ui'
import { StyleSheet, View } from 'react-native'

import type { TProjectRowMenuProps } from './project-row-menu-props'

export const ProjectRowMenu = ({
  onNewSession,
  onSettings,
  onOpenArchive,
  onOpenBacklog,
  children,
}: TProjectRowMenuProps) => {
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
          <Button label="New session" systemImage="square.and.pencil" onPress={onNewSession} />
          <Button label="Backlog" systemImage="checklist" onPress={onOpenBacklog} />
          <Button label="Archived" systemImage="archivebox" onPress={onOpenArchive} />
          <Button label="Settings" systemImage="gearshape" onPress={onSettings} />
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
