import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  FlatList,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native'

import type { RailPromptMark } from '@dltech/atlas-client/stream'

import type { ThreadRow } from '../rows'
import type { TranscriptRailHandle } from './transcript-rail'
import { ERailJumpStep, railJumpPlanOf, railJumpStepOf } from './transcript-rail-jump'
import {
  RAIL_SCROLL_RETRY_MS,
  type RailScrollFailure,
  railScrollRetryOf,
} from './transcript-rail-model'

type TScrollEvent = NativeSyntheticEvent<NativeScrollEvent>

type TScrollHandler = (event: TScrollEvent) => void

type TRailList = {
  current: Pick<FlatList<ThreadRow>, 'scrollToIndex' | 'scrollToOffset'> | null
}

type TJump = { index: number; attempt: number }

export const useTranscriptRail = ({
  scrollRows,
  allRows,
  marks,
  listRef,
  detachTail,
  revealRow,
  onRevealMark,
  onScroll,
  onScrollBeginDrag,
  onMomentumScrollBegin,
}: {
  scrollRows: readonly ThreadRow[]
  allRows: readonly ThreadRow[]
  marks: readonly RailPromptMark[]
  listRef: TRailList
  detachTail: () => void
  revealRow: (rowId: string) => void
  onRevealMark?: ((mark: RailPromptMark) => Promise<void>) | undefined
  onScroll: TScrollHandler
  onScrollBeginDrag: TScrollHandler
  onMomentumScrollBegin: TScrollHandler
}) => {
  const railRef = useRef<TranscriptRailHandle | null>(null)
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState<readonly string[] | null>(null)
  const jump = useRef<TJump | null>(null)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (pending === null) return
    const step = railJumpStepOf({ keys: pending, rows: scrollRows, allRows })
    if (step === null) return
    if (step.kind === ERailJumpStep.Reveal) {
      revealRow(step.revealKey)
      return
    }
    setPending(null)
    jump.current = { index: step.index, attempt: 0 }
    listRef.current?.scrollToIndex({ index: step.index, viewPosition: 0, animated: true })
  }, [allRows, listRef, pending, revealRow, scrollRows])

  useEffect(
    () => () => {
      if (retryTimer.current !== null) clearTimeout(retryTimer.current)
    },
    [],
  )

  const handleJump = useCallback(
    (args: { key: string }) => {
      detachTail()
      const plan = railJumpPlanOf({ marks, key: args.key })
      setPending(plan.keys)
      const release = plan.release
      if (release === undefined) return
      void onRevealMark?.(release)
    },
    [detachTail, marks, onRevealMark],
  )

  const handleScrollToIndexFailed = useCallback(
    (failure: RailScrollFailure) => {
      const attempt = jump.current?.index === failure.index ? jump.current.attempt : 0
      const retry = railScrollRetryOf({ failure, attempt })
      if (retry === null) {
        jump.current = null
        return
      }
      jump.current = { index: retry.index, attempt: retry.attempt }
      if (retry.offset > 0)
        listRef.current?.scrollToOffset({ offset: retry.offset, animated: false })
      if (retryTimer.current !== null) clearTimeout(retryTimer.current)
      retryTimer.current = setTimeout(() => {
        retryTimer.current = null
        listRef.current?.scrollToIndex({ index: retry.index, viewPosition: 0, animated: true })
      }, RAIL_SCROLL_RETRY_MS)
    },
    [listRef],
  )

  const handleItemLayout = useCallback((args: { id: string; event: LayoutChangeEvent }) => {
    railRef.current?.measureRow({ id: args.id, height: args.event.nativeEvent.layout.height })
  }, [])

  const handleScroll = useCallback(
    (event: TScrollEvent) => {
      onScroll(event)
      railRef.current?.handleScroll(event)
    },
    [onScroll],
  )

  const handleScrollBeginDrag = useCallback(
    (event: TScrollEvent) => {
      onScrollBeginDrag(event)
      railRef.current?.handleScrollStart()
    },
    [onScrollBeginDrag],
  )

  const handleMomentumScrollBegin = useCallback(
    (event: TScrollEvent) => {
      onMomentumScrollBegin(event)
      railRef.current?.handleScrollStart()
    },
    [onMomentumScrollBegin],
  )

  return {
    visible,
    handleScroll,
    handleScrollBeginDrag,
    handleMomentumScrollBegin,
    handleItemLayout,
    handleScrollToIndexFailed,
    railProps: {
      rows: allRows,
      marks,
      windowFirstId: scrollRows[0]?.id,
      handle: railRef,
      onJump: handleJump,
      onVisibleChange: setVisible,
    },
  }
}
