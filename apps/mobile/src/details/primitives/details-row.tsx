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
import { ChevronRight, type LucideIcon } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

const ICON_SLOT = 16
const CHEVRON_SIZE = 16
const LINE_BOX = 20
const PRESSED_ALPHA = 0.08

export const DetailsRow = ({
  icon,
  iconColor,
  leading,
  title,
  meta,
  detail,
  note,
  trailing,
  drillIn = false,
  tone = ETextTone.Foreground,
  onPress,
}: {
  icon?: LucideIcon
  iconColor?: string
  leading?: ReactNode
  title: string
  meta?: string
  detail?: ReactNode
  note?: string | undefined
  trailing?: ReactNode
  drillIn?: boolean
  tone?: ETextTone
  onPress?: () => void
}) => {
  const theme = useTheme()
  const pressedFill = withAlpha({ color: theme.foreground, alpha: PRESSED_ALPHA })
  const content = (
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
        {detail}
        {note === undefined ? null : (
          <Text size={ETextRole.Xs} tone={ETextTone.Destructive} numberOfLines={1}>
            {note}
          </Text>
        )}
      </View>
      {drillIn ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.chevron}
        >
          <Icon icon={ChevronRight} color={theme.mutedForeground} size={CHEVRON_SIZE} />
        </View>
      ) : null}
    </>
  )
  return (
    <View style={styles.row}>
      {onPress === undefined ? (
        <View style={styles.navigation}>{content}</View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[title, meta, note].filter((part) => part !== undefined).join(', ')}
          onPress={onPress}
          style={({ pressed }) => [
            styles.navigation,
            styles.pressable,
            pressed ? { backgroundColor: pressedFill } : null,
          ]}
        >
          {content}
        </Pressable>
      )}
      {trailing === undefined ? null : <View style={styles.trailing}>{trailing}</View>}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: space(2.5),
    paddingVertical: space(1),
  },
  navigation: {
    alignItems: 'flex-start',
    flex: 1,
    flexDirection: 'row',
    gap: space(2.5),
    minWidth: 0,
  },
  pressable: {
    borderRadius: radius(0.8),
    marginHorizontal: -space(1.5),
    paddingHorizontal: space(1.5),
  },
  iconSlot: {
    alignItems: 'center',
    height: LINE_BOX,
    justifyContent: 'center',
    width: ICON_SLOT,
  },
  text: {
    flex: 1,
    minWidth: 0,
  },
  chevron: {
    alignItems: 'center',
    flexShrink: 0,
    height: LINE_BOX,
    justifyContent: 'center',
  },
  trailing: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: space(1),
    minHeight: LINE_BOX,
  },
})
