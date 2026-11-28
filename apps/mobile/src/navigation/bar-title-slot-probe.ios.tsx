import { requireNativeView } from 'expo'
import { useCallback } from 'react'
import { type NativeSyntheticEvent, StyleSheet } from 'react-native'

import type { TBarSlot } from './bar-title-slot'

type TNativeProbeProps = {
  pointerEvents: 'none'
  style: typeof StyleSheet.absoluteFill
  onSlotChange: (event: NativeSyntheticEvent<TBarSlot>) => void
}

const NativeProbe = requireNativeView<TNativeProbeProps>('BarTitleSlot')

export const BarTitleSlotProbe = ({ onSlot }: { onSlot: (slot: TBarSlot) => void }) => {
  const handleSlotChange = useCallback(
    (event: NativeSyntheticEvent<TBarSlot>) => onSlot(event.nativeEvent),
    [onSlot],
  )
  return (
    <NativeProbe
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onSlotChange={handleSlotChange}
    />
  )
}
