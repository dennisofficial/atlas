import { requireNativeView } from 'expo'
import { useCallback } from 'react'
import { type NativeSyntheticEvent, StyleSheet } from 'react-native'

import type { TLayoutReport } from './layout-report'

type TNativeProbeProps = {
  pointerEvents: 'none'
  style: typeof StyleSheet.absoluteFill
  onLayoutReport: (event: NativeSyntheticEvent<TLayoutReport>) => void
}

const NativeProbe = requireNativeView<TNativeProbeProps>('DuoLayoutProbe')

export const DuoLayoutProbe = ({ onReport }: { onReport: (report: TLayoutReport) => void }) => {
  const handleLayoutReport = useCallback(
    (event: NativeSyntheticEvent<TLayoutReport>) => onReport(event.nativeEvent),
    [onReport],
  )
  return (
    <NativeProbe
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayoutReport={handleLayoutReport}
    />
  )
}
