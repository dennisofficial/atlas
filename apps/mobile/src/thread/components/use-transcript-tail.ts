import { useEffect, useRef, useState } from 'react'
import type { FlatList } from 'react-native'

import type { ThreadRow } from '../rows'
import {
  EScrollGesture,
  EScrollSignal,
  fillsViewport,
  FOLLOWING_TAIL,
  hasMeasuredLayout,
  pinOffsetOf,
  showsScrollToEnd,
  tailFollowAfter,
  type TScrollMetrics,
  type TTailFollow,
  type TTailPin,
} from '../tail-follow'
import { useLoadOlder } from './use-load-older'

const NEAR_TOP_PX = 400

const UNMEASURED: TTailPin = { offset: 0, contentHeight: 0, viewportHeight: 0 }

type TTranscriptList = { current: Pick<FlatList<ThreadRow>, 'scrollToOffset'> | null }

type TScrollEvent = { nativeEvent: TScrollMetrics }

type TLayoutEvent = { nativeEvent: { layout: { height: number } } }

const metricsOf = ({ offset, contentHeight, viewportHeight }: TTailPin): TScrollMetrics => ({
  contentOffset: { y: offset },
  contentSize: { height: contentHeight },
  layoutMeasurement: { height: viewportHeight },
})

export const useTranscriptTail = ({
  listRef,
  threadId,
  nativeBottom,
  keyboardVisible,
  awaitingFirstReveal,
  hasEarlier,
  showEarlier,
  reveal,
  revealPrepended,
  firstRowId,
  onLoadOlder,
}: {
  listRef: TTranscriptList
  threadId: string | undefined
  nativeBottom: number
  keyboardVisible: boolean
  awaitingFirstReveal: boolean
  hasEarlier: boolean
  showEarlier: () => void
  reveal: () => void
  revealPrepended: (firstRowIdBefore: string | undefined) => void
  firstRowId: string | undefined
  onLoadOlder: (() => Promise<number>) | undefined
}) => {
  const tail = useRef<TTailFollow>(FOLLOWING_TAIL)
  const measured = useRef<TTailPin>(UNMEASURED)
  const [scrollToEndVisible, setScrollToEndVisible] = useState(false)

  const publishScrollToEnd = () => {
    setScrollToEndVisible(
      showsScrollToEnd({
        following: tail.current.following,
        hasRows: awaitingFirstReveal,
        pin: measured.current,
        nativeBottom,
      }),
    )
  }

  const pinToTail = () => {
    if (!tail.current.following) return
    if (!hasMeasuredLayout(measured.current)) return
    const offset = pinOffsetOf({ ...measured.current, nativeBottom })
    if (offset === undefined) return
    measured.current = { ...measured.current, offset }
    listRef.current?.scrollToOffset({ offset, animated: false })
  }

  const settleAtTail = () => {
    pinToTail()
    if (!awaitingFirstReveal || !hasMeasuredLayout(measured.current)) return
    if (hasEarlier && !fillsViewport(measured.current)) {
      showEarlier()
      return
    }
    reveal()
  }

  useEffect(() => {
    tail.current = FOLLOWING_TAIL
    measured.current = { ...measured.current, offset: 0, contentHeight: 0 }
    setScrollToEndVisible(false)
  }, [threadId])

  useEffect(() => {
    if (keyboardVisible) pinToTail()
    publishScrollToEnd()
  }, [awaitingFirstReveal, keyboardVisible, nativeBottom])

  const signalOf = (signal: EScrollSignal) => (event: TScrollEvent) => {
    tail.current = tailFollowAfter({ state: tail.current, signal, metrics: event.nativeEvent })
    publishScrollToEnd()
  }

  const isNearTop = () => !tail.current.following && measured.current.offset <= NEAR_TOP_PX

  const loadOlder = useLoadOlder({
    onLoadOlder,
    firstRowId,
    isNearTop,
    reveal: revealPrepended,
  })

  const handleScroll = (event: TScrollEvent) => {
    measured.current = { ...measured.current, offset: event.nativeEvent.contentOffset.y }
    publishScrollToEnd()
    if (tail.current.following) return
    if (event.nativeEvent.contentOffset.y > NEAR_TOP_PX) return
    if (hasEarlier) {
      showEarlier()
      return
    }
    loadOlder()
  }

  const handleContentSizeChange = (_width: number, contentHeight: number) => {
    measured.current = { ...measured.current, contentHeight }
    settleAtTail()
    publishScrollToEnd()
  }

  const handleLayout = (event: TLayoutEvent) => {
    measured.current = { ...measured.current, viewportHeight: event.nativeEvent.layout.height }
    settleAtTail()
    publishScrollToEnd()
  }

  const handleJumpToTail = () => {
    tail.current = tailFollowAfter({
      state: tail.current,
      signal: EScrollSignal.JumpToTail,
      metrics: metricsOf(measured.current),
    })
    publishScrollToEnd()
    pinToTail()
  }

  const handleDetachTail = () => {
    tail.current = { following: false, gesture: EScrollGesture.None }
    publishScrollToEnd()
  }

  return {
    scrollToEndVisible,
    handleScroll,
    handleScrollBeginDrag: signalOf(EScrollSignal.BeginDrag),
    handleScrollEndDrag: signalOf(EScrollSignal.EndDrag),
    handleMomentumScrollBegin: signalOf(EScrollSignal.BeginMomentum),
    handleMomentumScrollEnd: signalOf(EScrollSignal.EndMomentum),
    handleContentSizeChange,
    handleLayout,
    handleJumpToTail,
    handleDetachTail,
  }
}
