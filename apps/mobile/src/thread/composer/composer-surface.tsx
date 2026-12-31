import { space } from '@dltech/atlas-ui/tokens'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { GlassSurface } from '../../navigation/glass-surface'
import { COMPOSER_FIELD_BORDER, COMPOSER_INSET, COMPOSER_RADIUS } from './composer-shape'

export const ComposerSurface = ({
  above,
  children,
}: {
  above?: ReactNode
  children: ReactNode
}) => (
  <View style={styles.dock}>
    {above}
    <GlassSurface style={styles.surface}>{children}</GlassSurface>
  </View>
)

export const composerSurfaceStyles = StyleSheet.create({
  field: {
    borderCurve: 'continuous',
    borderRadius: COMPOSER_RADIUS,
    borderWidth: COMPOSER_FIELD_BORDER,
    paddingHorizontal: COMPOSER_INSET,
  },
})

const styles = StyleSheet.create({
  dock: {
    paddingBottom: space(3),
    paddingHorizontal: space(4),
    paddingTop: space(2),
  },
  surface: {
    borderCurve: 'continuous',
    borderRadius: COMPOSER_RADIUS,
  },
})
