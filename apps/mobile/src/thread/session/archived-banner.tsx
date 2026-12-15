import {
  Button,
  EButtonSize,
  EButtonVariant,
  EFontWeight,
  ETextRole,
  ETextTone,
  Text,
  useTheme,
  withAlpha,
} from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { ARCHIVED_NOTICE, archivedBannerNoteOf } from './archived-notice'
import { useUnarchiveSession } from './use-unarchive-session'

export const ArchivedBanner = ({
  sessionId,
  top,
  sandboxRemoved = false,
  onRestored,
}: {
  sessionId: string
  top: number
  sandboxRemoved?: boolean
  onRestored?: (() => void) | undefined
}) => {
  const theme = useTheme()
  const { handleUnarchive, pending, failure, restored } = useUnarchiveSession({
    sessionId,
    onRestored,
  })

  return (
    <View style={[styles.frame, { paddingTop: top }]}>
      <View
        accessibilityRole="summary"
        accessibilityLabel={`${ARCHIVED_NOTICE} ${archivedBannerNoteOf({ restored, sandboxRemoved })}`}
        style={[
          styles.card,
          {
            backgroundColor: theme.card,
            borderColor: withAlpha({ color: theme.foreground, alpha: 0.1 }),
          },
        ]}
      >
        <View style={styles.copy}>
          <Text size={ETextRole.Sm} weight={EFontWeight.Medium}>
            {restored ? 'Restored' : ARCHIVED_NOTICE}
          </Text>
          <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
            {archivedBannerNoteOf({ restored, sandboxRemoved })}
          </Text>
          {failure === null ? null : (
            <Text size={ETextRole.Xs} tone={ETextTone.Destructive}>
              {failure}
            </Text>
          )}
        </View>
        {restored ? null : (
          <Button
            label="Restore"
            size={EButtonSize.Sm}
            variant={EButtonVariant.Outline}
            loading={pending}
            onPress={handleUnarchive}
          />
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: {
    paddingBottom: space(2),
    paddingHorizontal: space(3),
  },
  card: {
    alignItems: 'center',
    borderRadius: radius(1.4),
    borderWidth: 1,
    flexDirection: 'row',
    gap: space(2),
    paddingHorizontal: space(2.5),
    paddingVertical: space(1.5),
  },
  copy: {
    flex: 1,
    gap: space(0.5),
  },
})
