import { type ReactNode, useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { lastBarRoom, rememberBarRoom, type TBarRoom } from './bar-room'
import { BarRoomProbe } from './bar-room-probe'
import { fittedTitleWidthOf, LEAD_GAP, unmeasuredTitleWidthOf } from './header-leading'

export const FittedLeadingTitle = ({
  lead,
  title,
  glassTitle,
  buttons,
  barWidth,
  safeStart = false,
  fill = false,
}: {
  lead?: ReactNode
  title: ReactNode
  glassTitle: boolean
  buttons: number
  barWidth: number
  safeStart?: boolean
  fill?: boolean
}) => {
  const [room, setRoom] = useState<TBarRoom | null>(null)
  const handleRoom = useCallback((next: TBarRoom) => {
    rememberBarRoom(next)
    setRoom(next)
  }, [])
  const maxWidth =
    room === null
      ? unmeasuredTitleWidthOf({ barWidth, lastRoom: lastBarRoom(), buttons, safeStart })
      : fittedTitleWidthOf({ room, buttons })
  return (
    <View
      style={[
        styles.title,
        glassTitle ? styles.glassTitle : null,
        glassTitle && lead !== undefined ? styles.glassTitleWithLead : null,
        fill ? { width: maxWidth } : { maxWidth },
      ]}
    >
      {lead}
      <View style={styles.titleText}>{title}</View>
      <BarRoomProbe onRoom={handleRoom} />
    </View>
  )
}

const styles = StyleSheet.create({
  title: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: LEAD_GAP,
  },
  titleText: {
    flexShrink: 1,
  },
  glassTitle: {
    paddingHorizontal: 12,
  },
  glassTitleWithLead: {
    paddingLeft: 4,
  },
})
