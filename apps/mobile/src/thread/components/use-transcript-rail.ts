import { useCallback, useEffect, useRef, useState } from 'react'
import type { FlatList, NativeScrollEvent, NativeSyntheticEvent } from 'react-native'

import type { RailPromptMark } from '@dltech/atlas-client/stream'

import type { ThreadRow } from '../rows'
import type { TranscriptRailHandle } from './transcript-rail'
import { ERailJumpStep, railJumpPlanOf, railJumpStepOf } from './transcript-rail-jump'
import {
  RAIL_SCROLL_RETRY_MS,
  type RailScrollFailure,
  railScrollRetryOf,
  railViewPositionOf,
} from './transcript-rail-model'

type TScrollEvent = NativeSyntheticEvent<NativeScrollEvent>

type TScrollHandler = (event: TScrollEvent) => void

type TItemLayout = { nativeEvent: { layout: { height: number } } }

type TRailList = {
  current: Pick<FlatList<ThreadRow>, 'scrollToIndex' | 'scrollToOffset'> | null
}

type TJump = { index: number; attempt: number; animated: boolean; focusY?: number | undefined }

type TPending = { keys: readonly string[]; animated: boolean; focusY?: number | undefined }

export const useTranscriptRail = ({
  scrollRows,
  allRows,
  marks,
  listRef,
  topInset,
  bottomInset,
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
  topInset: number
  bottomInset: number
  detachTail: () => void
  revealRow: (rowId: string) => void
  onRevealMark?: ((mark: RailPromptMark) => Promise<void>) | undefined
  onScroll: TScrollHandler
  onScrollBeginDrag: TScrollHandler
  onMomentumScrollBegin: TScrollHandler
}) => {
  const railRef = useRef<TranscriptRailHandle | null>(null)
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState<TPending | null>(null)
  const jump = useRef<TJump | null>(null)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const heights = useRef(new Map<string, number>())
  const viewportHeight = useRef(0)

  const scrollToIndexAt = useCallback(
    (args: { index: number; animated: boolean; focusY?: number | undefined }) => {
      const rowId = scrollRows[args.index]?.id
      const viewport = viewportHeight.current
      if (args.focusY !== undefined && viewport > 0) {
        listRef.current?.scrollToIndex({
          index: args.index,
          viewPosition: 0,
          viewOffset: viewport / 2 - args.focusY,
          animated: args.animated,
        })
        return
      }
      listRef.current?.scrollToIndex({
        index: args.index,
        viewPosition: railViewPositionOf({
          rowHeight: rowId === undefined ? undefined : heights.current.get(rowId),
          viewportHeight: viewport,
        }),
        animated: args.animated,
      })
    },
    [listRef, scrollRows],
  )

  useEffect(() => {
    if (pending === null) return
    const step = railJumpStepOf({ keys: pending.keys, rows: scrollRows, allRows })
    if (step === null) return
    if (step.kind === ERailJumpStep.Reveal) {
      revealRow(step.revealKey)
      return
    }
    setPending(null)
    const target = { index: step.index, animated: pending.animated, focusY: pending.focusY }
    jump.current = { ...target, attempt: 0 }
    scrollToIndexAt(target)
  }, [allRows, pending, revealRow, scrollRows, scrollToIndexAt])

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
      setPending({ keys: plan.keys, animated: true })
      const release = plan.release
      if (release === undefined) return
      void onRevealMark?.(release)
    },
    [detachTail, marks, onRevealMark],
  )

  const centreRow = useCallback(
    (args: { rowId: string; focusY?: number | undefined; animated?: boolean | undefined }) => {
      detachTail()
      setPending({
        keys: [args.rowId],
        animated: args.animated ?? false,
        focusY: args.focusY,
      })
    },
    [detachTail],
  )

  const handleScrollToIndexFailed = useCallback(
    (failure: RailScrollFailure) => {
      const current = jump.current?.index === failure.index ? jump.current : undefined
      const attempt = current?.attempt ?? 0
      const retry = railScrollRetryOf({ failure, attempt, viewportHeight: viewportHeight.current })
      if (retry === null) {
        jump.current = null
        return
      }
      const target = {
        index: retry.index,
        animated: current?.animated ?? true,
        focusY: current?.focusY,
      }
      jump.current = { ...target, attempt: retry.attempt }
      if (retry.offset > 0)
        listRef.current?.scrollToOffset({ offset: retry.offset, animated: false })
      if (retryTimer.current !== null) clearTimeout(retryTimer.current)
      retryTimer.current = setTimeout(() => {
        retryTimer.current = null
        scrollToIndexAt(target)
      }, RAIL_SCROLL_RETRY_MS)
    },
    [listRef, scrollToIndexAt],
  )

  const handleItemLayout = useCallback((args: { id: string; event: TItemLayout }) => {
    const height = args.event.nativeEvent.layout.height
    heights.current.set(args.id, height)
    railRef.current?.measureRow({ id: args.id, height })
  }, [])

  const handleScroll = useCallback(
    (event: TScrollEvent) => {
      viewportHeight.current = event.nativeEvent.layoutMeasurement.height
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
    centreRow,
    handleScroll,
    handleScrollBeginDrag,
    handleMomentumScrollBegin,
    handleItemLayout,
    handleScrollToIndexFailed,
    railProps: {
      rows: allRows,
      marks,
      windowFirstId: scrollRows[0]?.id,
      topInset,
      bottomInset,
      handle: railRef,
      onJump: handleJump,
      onVisibleChange: setVisible,
    },
  }
}
