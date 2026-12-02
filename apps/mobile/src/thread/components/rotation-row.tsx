import { messageTimeOf } from '@dltech/atlas-client/transcript'
import {
  Card,
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Markdown,
  Separator,
  Text,
  useTheme,
} from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { ChevronDown } from 'lucide-react-native'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { copyCode } from '../../clipboard/copy-code'
import type { RotationRow } from '../rows'

const INSTRUCTIONS_LABEL = 'Your instructions'

export const RotationRowView = ({ row }: { row: RotationRow }) => {
  const theme = useTheme()
  const [open, setOpen] = useState(false)
  const handleToggle = () => setOpen((value) => !value)
  const time = messageTimeOf({ at: row.at, now: Date.now() })
  const rule = [styles.rule, { backgroundColor: theme.border }]
  return (
    <View style={styles.root}>
      <View style={styles.divider}>
        <View style={rule} />
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${row.text}, ${open ? 'hide brief' : 'show brief'}`}
          hitSlop={{ top: space(2), bottom: space(2) }}
          onPress={handleToggle}
          style={({ pressed }) => [
            styles.toggle,
            pressed || open ? { backgroundColor: theme.muted } : undefined,
          ]}
        >
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1} style={styles.label}>
            {row.text}
          </Text>
          {time === undefined ? null : (
            <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.time}>
              {time}
            </Text>
          )}
          <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
            <Icon icon={ChevronDown} color={theme.mutedForeground} size={12} />
          </View>
        </Pressable>
        <View style={rule} />
      </View>
      {open ? (
        <Card>
          {row.instructions === undefined ? null : (
            <>
              <View style={styles.instructions}>
                <Text size={ETextRole.Xs} weight={EFontWeight.Medium} tone={ETextTone.Muted}>
                  {INSTRUCTIONS_LABEL}
                </Text>
                <Text size={ETextRole.Sm} selectable>
                  {row.instructions}
                </Text>
              </View>
              <Separator />
            </>
          )}
          <Markdown value={row.handoff} selectable onCopyCode={copyCode} />
        </Card>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    gap: space(3),
  },
  divider: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
  },
  rule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    minWidth: space(8),
  },
  toggle: {
    alignItems: 'center',
    borderRadius: radius(0.8),
    flexDirection: 'row',
    flexShrink: 1,
    gap: space(1),
    paddingHorizontal: space(2),
    paddingVertical: space(1),
  },
  label: {
    flexShrink: 1,
  },
  time: {
    fontVariant: ['tabular-nums'],
    opacity: 0.7,
  },
  instructions: {
    gap: space(1),
  },
})
