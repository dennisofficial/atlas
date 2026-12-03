import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  FlatList,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native'

import type { ThreadRow } from '../rows'
import type { TranscriptRailHandle } from './transcript-rail'

type TScrollEvent = NativeSyntheticEvent<NativeScrollEvent>

type TScrollHandler = (event: TScrollEvent) => void

type TRailList = { current: Pick<FlatList<ThreadRow>, 'scrollToIndex'> | null }

export const useTranscriptRail = ({
  scrollRows,
  markRows,
  listRef,
  detachTail,
  revealRow,
  onScroll,
  onScrollBeginDrag,
  onMomentumScrollBegin,
}: {
  scrollRows: readonly ThreadRow[]
  markRows: readonly ThreadRow[]
  listRef: TRailList
  detachTail: () => void
  revealRow: (rowId: string) => void
  onScroll: TScrollHandler
  onScrollBeginDrag: TScrollHandler
  onMomentumScrollBegin: TScrollHandler
}) => {
  const railRef = useRef<TranscriptRailHandle | null>(null)
  const [visible, setVisible] = useState(false)
  const [pendingKey, setPendingKey] = useState<string | null>(null)

  useEffect(() => {
    if (pendingKey === null) return
    const index = scrollRows.findIndex((row) => row.id === pendingKey)
    if (index < 0) return
    setPendingKey(null)
    listRef.current?.scrollToIndex({ index, viewPosition: 0, animated: true })
  }, [listRef, pendingKey, scrollRows])

  const handleJump = useCallback(
    (args: { key: string }) => {
      detachTail()
      setPendingKey(args.key)
      if (scrollRows.some((row) => row.id === args.key)) return
      revealRow(args.key)
    },
    [detachTail, revealRow, scrollRows],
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
    railProps: {
      rows: markRows,
      windowFirstId: scrollRows[0]?.id,
      handle: railRef,
      onJump: handleJump,
      onVisibleChange: setVisible,
    },
  }
}
