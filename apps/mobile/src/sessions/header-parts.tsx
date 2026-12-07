import { EFontFamily, ETextRole, ETextTone, Icon, Text, useTheme } from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { ChevronRight } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

const ICON_BUTTON_HIT_SLOP = space(2.5)

export const Chevron = ({ open, color, size }: { open: boolean; color: string; size: number }) => (
  <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
    <Icon icon={ChevronRight} color={color} size={size} />
  </View>
)

export const Count = ({ value }: { value: number }) => (
  <Text size={ETextRole.Xs} family={EFontFamily.Mono} tone={ETextTone.Muted}>
    {value}
  </Text>
)

export const RowButton = ({
  label,
  expanded,
  onPress,
  children,
}: {
  label: string
  expanded?: boolean
  onPress: () => void
  children: ReactNode
}) => {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      hitSlop={ICON_BUTTON_HIT_SLOP}
      onPress={onPress}
      style={({ pressed }) => [
        headerStyles.rowButton,
        pressed ? { backgroundColor: theme.sidebarAccent } : null,
      ]}
    >
      {children}
    </Pressable>
  )
}

export const headerStyles = StyleSheet.create({
  header: {
    alignItems: 'center',
    borderRadius: radius(0.8),
    flexDirection: 'row',
    gap: space(1.5),
    height: 28,
    marginBottom: space(0.5),
    paddingHorizontal: space(2),
  },
  rowButton: {
    alignItems: 'center',
    borderRadius: radius(0.8),
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
})
