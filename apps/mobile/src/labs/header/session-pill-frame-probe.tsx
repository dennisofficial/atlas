import { type ComponentRef, useRef, useSyncExternalStore } from 'react'
import { StyleSheet, View } from 'react-native'

import {
  lastSessionPillFrame,
  rememberSessionPillFrame,
  subscribeSessionPillFrame,
} from './session-pill-frame'

export const useSessionPillFrame = () =>
  useSyncExternalStore(subscribeSessionPillFrame, lastSessionPillFrame)

export const SessionPillFrameProbe = () => {
  const ref = useRef<ComponentRef<typeof View>>(null)
  const handleLayout = () =>
    ref.current?.measureInWindow((left, _top, width) => rememberSessionPillFrame({ left, width }))
  return (
    <View ref={ref} pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={handleLayout} />
  )
}
