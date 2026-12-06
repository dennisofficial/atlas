import { useIsDark, useTheme } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import { Button, ContextMenu, Host, RNHostView } from '@expo/ui/swift-ui'
import { StyleSheet, View } from 'react-native'

import {
  CHANGE_PHOTO_LABEL,
  CHANGE_PHOTO_SYMBOL,
  REORDER_PROJECTS_LABEL,
  REORDER_PROJECTS_SYMBOL,
  type TProjectHeaderMenuProps,
} from './project-header-menu-props'

export const ProjectHeaderMenu = ({
  onReorder,
  onChangePhoto,
  children,
}: TProjectHeaderMenuProps) => {
  const theme = useTheme()
  const dark = useIsDark()
  return (
    <Host colorScheme={dark ? 'dark' : 'light'} matchContents={{ vertical: true }}>
      <ContextMenu>
        <ContextMenu.Trigger>
          <RNHostView matchContents={{ vertical: true }}>
            <View style={[styles.preview, { backgroundColor: theme.sidebar }]}>{children}</View>
          </RNHostView>
        </ContextMenu.Trigger>
        <ContextMenu.Items>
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
