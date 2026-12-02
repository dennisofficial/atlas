import { radius, space } from '@dltech/atlas-ui/tokens'
import { StyleSheet } from 'react-native'

import { GlassSurface } from '../../navigation/glass-surface'
import type { SessionHeader } from '../session/session-header'
import { SessionTitle } from './session-title'

export const SessionTitleGlass = ({ header }: { header: SessionHeader }) => (
  <GlassSurface style={styles.surface}>
    <SessionTitle header={header} />
  </GlassSurface>
)

const styles = StyleSheet.create({
  surface: {
    borderCurve: 'continuous',
    borderRadius: radius(1),
    flexShrink: 1,
    paddingHorizontal: 12,
    paddingVertical: space(0.5),
  },
})
