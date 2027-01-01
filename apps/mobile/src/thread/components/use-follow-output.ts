import { useRef } from 'react'
import type { ScrollViewInstance } from 'react-native'

import {
  EScrollSignal,
  FOLLOWING_TAIL,
  tailFollowAfter,
  type TScrollMetrics,
  type TTailFollow,
} from '../tail-follow'

const AT_BOTTOM_PX = 16

type TScrollEvent = { nativeEvent: TScrollMetrics }

export const useFollowOutput = ({ live }: { live: boolean }) => {
  const ref = useRef<ScrollViewInstance>(null)
  const tail = useRef<TTailFollow>(FOLLOWING_TAIL)
  const hasBeenLive = useRef(live)
  if (live) hasBeenLive.current = true

  const signalOf = (signal: EScrollSignal) => (event: TScrollEvent) => {
    tail.current = tailFollowAfter({
      state: tail.current,
      signal,
      metrics: event.nativeEvent,
      nearBottomPx: AT_BOTTOM_PX,
    })
  }

  const handleFollow = () => {
    if (!hasBeenLive.current || !tail.current.following) return
    ref.current?.scrollToEnd({ animated: false })
  }

  return {
    ref,
    handleFollow,
    handleScrollBeginDrag: signalOf(EScrollSignal.BeginDrag),
    handleScrollEndDrag: signalOf(EScrollSignal.EndDrag),
    handleMomentumScrollBegin: signalOf(EScrollSignal.BeginMomentum),
    handleMomentumScrollEnd: signalOf(EScrollSignal.EndMomentum),
  }
}
