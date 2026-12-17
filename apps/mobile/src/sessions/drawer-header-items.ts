import {
  type ESidebarDensity,
  SIDEBAR_DENSITY_CHOICES,
  SIDEBAR_DENSITY_TITLE,
} from '@dltech/atlas-client/stream'
import type { HeaderBarButtonItem, SearchBarProps } from 'react-native-screens'

import { ESessionsListLayout } from '../layout/posture'

export const usesNativeSearchOf = ({ listLayout }: { listLayout: ESessionsListLayout }): boolean =>
  listLayout !== ESessionsListLayout.Panel

export const drawerSearchBarPropsOf = (): Pick<
  SearchBarProps,
  'allowToolbarIntegration' | 'autoCapitalize' | 'placeholder' | 'placement'
> => ({
  allowToolbarIntegration: false,
  autoCapitalize: 'none',
  placeholder: 'Search',
  placement: 'integratedButton',
})

const newSessionBarItemOf = ({ onPress }: { onPress: () => void }): HeaderBarButtonItem => ({
  accessibilityLabel: 'New session',
  icon: { type: 'sfSymbol', name: 'plus' },
  onPress,
  type: 'button',
})

const archivedBarItemOf = ({ onPress }: { onPress: () => void }): HeaderBarButtonItem => ({
  accessibilityLabel: 'Archived sessions',
  icon: { type: 'sfSymbol', name: 'archivebox' },
  onPress,
  type: 'button',
})

const densityBarItemOf = ({
  density,
  onDensity,
}: {
  density: ESidebarDensity
  onDensity: (density: ESidebarDensity) => void
}): HeaderBarButtonItem => ({
  accessibilityLabel: 'View options',
  icon: { type: 'sfSymbol', name: 'slider.horizontal.3' },
  menu: {
    title: SIDEBAR_DENSITY_TITLE,
    singleSelection: true,
    items: SIDEBAR_DENSITY_CHOICES.map((choice) => ({
      onPress: () => onDensity(choice.density),
      state: choice.density === density ? 'on' : 'off',
      title: choice.label,
      type: 'action',
    })),
  },
  type: 'menu',
})

export const drawerBarItemsOf = ({
  density,
  onDensity,
  onNewSession,
  onOpenArchive,
}: {
  density: ESidebarDensity
  onDensity: (density: ESidebarDensity) => void
  onNewSession: () => void
  onOpenArchive: () => void
}): { right: HeaderBarButtonItem[] } => ({
  right: [
    densityBarItemOf({ density, onDensity }),
    archivedBarItemOf({ onPress: onOpenArchive }),
    newSessionBarItemOf({ onPress: onNewSession }),
  ],
})
