import type { NativeStackHeaderItem } from 'expo-router'

export const DETAILS_BUTTON_LABEL = 'Session details'

export const detailsHeaderItemOf = ({
  open,
  onToggle,
}: {
  open: boolean
  onToggle: () => void
}): NativeStackHeaderItem => ({
  type: 'button',
  label: DETAILS_BUTTON_LABEL,
  icon: { type: 'sfSymbol', name: open ? 'info.circle.fill' : 'info.circle' },
  accessibilityLabel: DETAILS_BUTTON_LABEL,
  selected: open,
  onPress: onToggle,
})
