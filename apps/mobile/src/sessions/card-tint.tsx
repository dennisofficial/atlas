import { useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { radius } from '@dltech/atlas-ui/tokens'
import type { ReactElement } from 'react'
import { StyleSheet, View } from 'react-native'

import { cardSurfaceOf, type ICardEdges, SELECTED_CARD_ALPHA } from './selected-card'
import { LIST_ROW_GAP } from './session-row-layout'

export const useGroupSurface = ({ selected }: { selected: boolean }): string => {
  const theme = useTheme()
  if (!selected) return theme.sidebar
  return cardSurfaceOf({ accent: theme.sidebarAccent, base: theme.sidebar })
}

export const CardTint = ({
  edges,
  children,
}: {
  edges: ICardEdges | null
  children: ReactElement
}) => {
  const theme = useTheme()
  if (edges === null) return children
  return (
    <View
      style={[
        { backgroundColor: withAlpha({ color: theme.sidebarAccent, alpha: SELECTED_CARD_ALPHA }) },
        edges.top ? styles.top : null,
        edges.bottom ? styles.bottom : styles.bridge,
      ]}
    >
      {children}
    </View>
  )
}

const CARD_RADIUS = radius(1.4)

const styles = StyleSheet.create({
  top: {
    borderTopLeftRadius: CARD_RADIUS,
    borderTopRightRadius: CARD_RADIUS,
  },
  bottom: {
    borderBottomLeftRadius: CARD_RADIUS,
    borderBottomRightRadius: CARD_RADIUS,
  },
  bridge: {
    marginBottom: -LIST_ROW_GAP,
    paddingBottom: LIST_ROW_GAP,
  },
})
