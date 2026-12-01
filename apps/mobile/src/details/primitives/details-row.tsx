import {
  EFontWeight,
  ETextRole,
  ETextTone,
  Icon,
  Text,
  useTheme,
  withAlpha,
} from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import type { LucideIcon } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

const ICON_SLOT = 16
const PRESSED_ALPHA = 0.08

export const DetailsRow = ({
  icon,
  iconColor,
  leading,
  title,
  meta,
  trailing,
  tone = ETextTone.Foreground,
  onPress,
}: {
  icon?: LucideIcon
  iconColor?: string
  leading?: ReactNode
  title: string
  meta?: string
  trailing?: ReactNode
  tone?: ETextTone
  onPress?: () => void
}) => {
  const theme = useTheme()
  const pressedFill = withAlpha({ color: theme.foreground, alpha: PRESSED_ALPHA })
  const body = (
    <>
      <View style={styles.iconSlot}>
        {leading ??
          (icon === undefined ? null : (
            <Icon icon={icon} color={iconColor ?? theme.mutedForeground} size={14} />
          ))}
      </View>
      <View style={styles.text}>
        <Text size={ETextRole.Sm} tone={tone} weight={EFontWeight.Regular} numberOfLines={1}>
          {title}
        </Text>
        {meta === undefined ? null : (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted} numberOfLines={1}>
            {meta}
          </Text>
        )}
      </View>
      {trailing === undefined ? null : <View style={styles.trailing}>{trailing}</View>}
    </>
  )
  if (onPress === undefined) return <View style={styles.row}>{body}</View>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={meta === undefined ? title : `${title}, ${meta}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        styles.pressable,
        pressed ? { backgroundColor: pressedFill } : null,
      ]}
    >
      {body}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: space(2.5),
    paddingVertical: space(1),
  },
  pressable: {
    borderRadius: radius(0.8),
    marginHorizontal: -space(1.5),
    paddingHorizontal: space(1.5),
  },
  iconSlot: {
    alignItems: 'center',
    height: 20,
    justifyContent: 'center',
    width: ICON_SLOT,
  },
  text: {
    flex: 1,
    minWidth: 0,
  },
  trailing: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: space(1),
    minHeight: 20,
  },
})
