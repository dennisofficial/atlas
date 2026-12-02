import type { NativeStackNavigationOptions } from 'expo-router'
import type { ReactNode } from 'react'

import type { TDetailsCardControl } from '../../details/use-details-card'
import { detailsHeaderItemOf } from '../../navigation/details-button'

export const nativeSessionHeaderOptionsOf = ({
  title,
  renderTitle,
  details,
}: {
  title: string
  renderTitle: () => ReactNode
  details: TDetailsCardControl
}): NativeStackNavigationOptions => ({
  title,
  headerTitle: renderTitle,
  headerBackVisible: false,
  unstable_headerRightItems: () => [
    detailsHeaderItemOf({ open: details.open, onToggle: details.toggle }),
  ],
})
