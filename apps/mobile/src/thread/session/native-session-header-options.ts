import type { NativeStackHeaderItem, NativeStackNavigationOptions } from 'expo-router'
import type { ReactNode } from 'react'

import type { TDetailsCardControl } from '../../details/use-details-card'
import { detailsHeaderItemOf } from '../../navigation/details-button'

export const nativeSessionHeaderOptionsOf = ({
  title,
  renderTitle,
  onSessionsPress,
  details,
}: {
  title: string
  renderTitle: () => ReactNode
  onSessionsPress: () => void
  details: TDetailsCardControl
}): NativeStackNavigationOptions => ({
  title,
  headerTitle: renderTitle,
  headerBackVisible: false,
  unstable_headerLeftItems: (): NativeStackHeaderItem[] => [
    {
      type: 'button',
      label: 'Sessions',
      icon: { type: 'sfSymbol', name: 'sidebar.left' },
      accessibilityLabel: 'Sessions',
      onPress: onSessionsPress,
    },
  ],
  unstable_headerRightItems: () => [
    detailsHeaderItemOf({ open: details.open, onToggle: details.toggle }),
  ],
})
