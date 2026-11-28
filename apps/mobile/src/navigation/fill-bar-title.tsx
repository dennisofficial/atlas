import { type ReactNode, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { pillPlacementOf, type TBarSlot } from './bar-title-slot'
import { BarTitleSlotProbe } from './bar-title-slot-probe'
import { GlassSurface } from './glass-surface'
import { LEAD_GAP } from './header-leading'

const BAR_PILL_HEIGHT = 44

export const FillBarTitle = ({
  lead,
  title,
  estimatedWidth,
}: {
  lead?: ReactNode
  title: ReactNode
  estimatedWidth: number
}) => {
  const [slot, setSlot] = useState<TBarSlot | null>(null)
  const placement = pillPlacementOf({ slot, estimatedWidth })
  return (
    <View style={{ width: placement.frameWidth }}>
      <BarTitleSlotProbe onSlot={setSlot} />
      <GlassSurface
        style={[
          styles.pill,
          lead === undefined ? null : styles.pillWithLead,
          { marginLeft: placement.offset, width: placement.width },
        ]}
      >
        {lead}
        <View style={styles.text}>{title}</View>
      </GlassSurface>
    </View>
  )
}

const styles = StyleSheet.create({
  pill: {
    alignItems: 'center',
    borderRadius: BAR_PILL_HEIGHT / 2,
    flexDirection: 'row',
    gap: LEAD_GAP,
    minHeight: BAR_PILL_HEIGHT,
    paddingHorizontal: 12,
    paddingVertical: 1,
  },
  pillWithLead: {
    paddingLeft: 4,
  },
  text: {
    flex: 1,
  },
})
