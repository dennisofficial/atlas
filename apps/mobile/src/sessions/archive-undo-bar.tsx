import {
  Button,
  EButtonSize,
  EButtonVariant,
  EFontWeight,
  ETextRole,
  ETextTone,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { useEffect } from 'react'
import { AccessibilityInfo, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import type { TArchiveUndo } from './use-archive-session'

export const ArchiveUndoBar = ({
  undo,
  onUndo,
}: {
  undo: TArchiveUndo | null
  onUndo: () => void
}) => {
  const theme = useTheme()
  const title = undo?.entry.title

  useEffect(() => {
    if (title === undefined) return
    AccessibilityInfo.announceForAccessibility(`Archived ${title}`)
  }, [title])

  if (undo === null) return null
  return (
    <SafeAreaView edges={['bottom']} pointerEvents="box-none" style={styles.layer}>
      <View
        style={[styles.bar, { backgroundColor: theme.popover, borderColor: theme.border }]}
        accessibilityLabel={`Archived ${undo.entry.title}`}
      >
        <View style={styles.copy}>
          <Text size={ETextRole.Sm} weight={EFontWeight.Medium}>
            Archived
          </Text>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
            {undo.entry.title}
          </Text>
        </View>
        <Button
          label="Undo"
          size={EButtonSize.Sm}
          variant={EButtonVariant.Secondary}
          onPress={onUndo}
        />
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  layer: {
    bottom: 0,
    left: 0,
    paddingHorizontal: space(3),
    position: 'absolute',
    right: 0,
  },
  bar: {
    alignItems: 'center',
    borderRadius: radius(1.4),
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: space(3),
    marginBottom: space(3),
    paddingLeft: space(3.5),
    paddingRight: space(2),
    paddingVertical: space(2),
    shadowColor: '#000000',
    shadowOffset: { height: 8, width: 0 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
  },
  copy: {
    flex: 1,
    gap: space(0.5),
  },
})
