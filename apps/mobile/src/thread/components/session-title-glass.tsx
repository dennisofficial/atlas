import { radius, space } from '@dltech/atlas-ui/tokens'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { GlassSurface } from '../../navigation/glass-surface'
import { LEAD_GAP } from '../../navigation/header-leading'
import type { SessionHeader } from '../session/session-header'
import { SessionTitle } from './session-title'

export const SessionTitleGlass = ({
  header,
  lead,
  stretched = true,
}: {
  header: SessionHeader
  lead?: ReactNode
  stretched?: boolean
}) => (
  <GlassSurface
    style={[
      styles.surface,
      lead !== undefined ? styles.surfaceWithLead : null,
      stretched ? styles.stretched : null,
    ]}
  >
    {lead}
    <View style={styles.title}>
      <SessionTitle header={header} />
    </View>
  </GlassSurface>
)

const styles = StyleSheet.create({
  surface: {
    alignItems: 'center',
    borderCurve: 'continuous',
    borderRadius: radius(1),
    flexDirection: 'row',
    flexShrink: 1,
    gap: LEAD_GAP,
    paddingLeft: 12,
    paddingRight: 12,
    paddingVertical: space(0.5),
  },
  surfaceWithLead: {
    paddingLeft: 4,
  },
  stretched: {
    alignSelf: 'stretch',
    flexGrow: 1,
  },
  title: {
    flexShrink: 1,
  },
})
