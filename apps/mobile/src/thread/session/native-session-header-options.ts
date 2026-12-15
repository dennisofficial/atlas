import type { NativeStackHeaderItem, NativeStackNavigationOptions } from 'expo-router'
import type { ReactNode } from 'react'

import type { TDetailsCardControl } from '../../details/use-details-card'
import { detailsHeaderItemOf } from '../../navigation/details-button'

const sessionsItemOf = (onPress: () => void): NativeStackHeaderItem => ({
  type: 'button',
  label: 'Sessions',
  icon: { type: 'sfSymbol', name: 'sidebar.left' },
  accessibilityLabel: 'Sessions',
  onPress,
})

export const nativeSessionHeaderOptionsOf = ({
  title,
  renderTitle,
  onSessionsPress,
  details,
}: {
  title: string
  renderTitle: () => ReactNode
  onSessionsPress: () => void
  details: TDetailsCardControl | undefined
}): NativeStackNavigationOptions => ({
  title,
  headerTitle: renderTitle,
  headerBackVisible: false,
  headerLeft: undefined,
  headerRight: undefined,
  unstable_headerLeftItems: () => [sessionsItemOf(onSessionsPress)],
  unstable_headerRightItems: () =>
    details === undefined
      ? []
      : [detailsHeaderItemOf({ open: details.open, onToggle: details.toggle })],
})
