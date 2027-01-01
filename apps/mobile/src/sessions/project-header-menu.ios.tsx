import { useIsDark } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import { Button, ContextMenu, Host, RNHostView } from '@expo/ui/swift-ui'
import { StyleSheet, View } from 'react-native'

import {
  BACKLOG_LABEL,
  BACKLOG_SYMBOL,
  CHANGE_PHOTO_LABEL,
  CHANGE_PHOTO_SYMBOL,
  PROJECT_ARCHIVE_LABEL,
  PROJECT_ARCHIVE_SYMBOL,
  REORDER_PROJECTS_LABEL,
  REORDER_PROJECTS_SYMBOL,
  type TProjectHeaderMenuProps,
} from './project-header-menu-props'

export const ProjectHeaderMenu = ({
  surface,
  onReorder,
  onChangePhoto,
  onOpenArchive,
  onOpenBacklog,
  children,
}: TProjectHeaderMenuProps) => {
  const dark = useIsDark()
  return (
    <Host colorScheme={dark ? 'dark' : 'light'} matchContents={{ vertical: true }}>
      <ContextMenu>
        <ContextMenu.Trigger>
          <RNHostView matchContents={{ vertical: true }}>
            <View style={[styles.preview, { backgroundColor: surface }]}>{children}</View>
          </RNHostView>
        </ContextMenu.Trigger>
        <ContextMenu.Items>
          <Button label={BACKLOG_LABEL} systemImage={BACKLOG_SYMBOL} onPress={onOpenBacklog} />
          <Button
            label={PROJECT_ARCHIVE_LABEL}
            systemImage={PROJECT_ARCHIVE_SYMBOL}
            onPress={onOpenArchive}
          />
          <Button
            label={REORDER_PROJECTS_LABEL}
            systemImage={REORDER_PROJECTS_SYMBOL}
            onPress={onReorder}
          />
          <Button
            label={CHANGE_PHOTO_LABEL}
            systemImage={CHANGE_PHOTO_SYMBOL}
            onPress={onChangePhoto}
          />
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
