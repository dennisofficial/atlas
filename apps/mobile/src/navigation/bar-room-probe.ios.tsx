import { requireNativeView } from 'expo'
import { useCallback } from 'react'
import { type NativeSyntheticEvent, StyleSheet } from 'react-native'

import type { TBarRoom } from './bar-room'

type TNativeProbeProps = {
  pointerEvents: 'none'
  style: typeof StyleSheet.absoluteFill
  onRoom: (event: NativeSyntheticEvent<TBarRoom>) => void
}

const NativeProbe = requireNativeView<TNativeProbeProps>('BarRoom')

export const BarRoomProbe = ({ onRoom }: { onRoom: (room: TBarRoom) => void }) => {
  const handleRoom = useCallback(
    (event: NativeSyntheticEvent<TBarRoom>) => onRoom(event.nativeEvent),
    [onRoom],
  )
  return <NativeProbe pointerEvents="none" style={StyleSheet.absoluteFill} onRoom={handleRoom} />
}
