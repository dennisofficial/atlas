import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { GlassSurface } from '../../navigation/glass-surface'
import type { SessionHeader } from '../session/session-header'
import { SessionTitle } from './session-title'

export const SessionTitleGlass = ({
  header,
  maxWidth,
}: {
  header: SessionHeader
  maxWidth: number
}) => (
  <GlassSurface style={[styles.surface, { maxWidth }]}>
    <View style={styles.title}>
      <SessionTitle header={header} />
    </View>
  </GlassSurface>
)

const styles = StyleSheet.create({
  surface: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: 999,
    flexDirection: 'row',
    flexShrink: 1,
    paddingHorizontal: space(4),
    paddingVertical: space(0.5),
  },
  title: {
    flexShrink: 1,
  },
})
