import { useIsDark, useTheme } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import { Button, ContextMenu, Host, RNHostView } from '@expo/ui/swift-ui'
import { StyleSheet, View } from 'react-native'

import { archiveMenuItemOf } from './archive-menu-item'
import { detailsMenuItemOf } from './details-menu-item'
import { renameMenuItemOf } from './rename-menu-item'
import type { TSessionRowMenuProps } from './session-row-menu-props'

export const SessionRowMenu = ({
  archived,
  onArchive,
  onDetails,
  onRename,
  children,
}: TSessionRowMenuProps) => {
  const theme = useTheme()
  const dark = useIsDark()
  const archive = archiveMenuItemOf(archived)
  const details = detailsMenuItemOf()
  const rename = renameMenuItemOf()
  return (
    <Host colorScheme={dark ? 'dark' : 'light'} matchContents={{ vertical: true }}>
      <ContextMenu>
        <ContextMenu.Trigger>
          <RNHostView matchContents={{ vertical: true }}>
            <View style={[styles.preview, { backgroundColor: theme.sidebar }]}>{children}</View>
          </RNHostView>
        </ContextMenu.Trigger>
        <ContextMenu.Items>
          <Button label={details.label} systemImage={details.systemImage} onPress={onDetails} />
          <Button label={rename.label} systemImage={rename.systemImage} onPress={onRename} />
          <Button label={archive.label} systemImage={archive.systemImage} onPress={onArchive} />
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
