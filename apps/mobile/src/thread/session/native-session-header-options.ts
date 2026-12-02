import type { NativeStackHeaderItem, NativeStackNavigationOptions } from 'expo-router'
import type { ReactNode } from 'react'

import type { TDetailsCardControl } from '../../details/use-details-card'
import { detailsHeaderItemOf } from '../../navigation/details-button'

export type TSessionsHeaderControl = { kind: 'item'; onPress: () => void } | { kind: 'none' }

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
  sessions,
  details,
}: {
  title: string
  renderTitle: () => ReactNode
  sessions: TSessionsHeaderControl
  details: TDetailsCardControl
}): NativeStackNavigationOptions => {
  const options: NativeStackNavigationOptions = {
    title,
    headerTitle: renderTitle,
    headerBackVisible: false,
    unstable_headerRightItems: () => [
      detailsHeaderItemOf({ open: details.open, onToggle: details.toggle }),
    ],
  }
  if (sessions.kind === 'none') return options
  const { onPress } = sessions
  return { ...options, unstable_headerLeftItems: () => [sessionsItemOf(onPress)] }
}
