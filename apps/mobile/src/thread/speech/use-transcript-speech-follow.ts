import { type ElementRef, type RefObject, useCallback, useRef } from 'react'
import type { NativeScrollEvent, NativeSyntheticEvent, View } from 'react-native'

import { EFollowScroll, followFocusYOf, followScrollOf } from './follow-scroll'
import type { ISpeechFollowRequest } from './speech-follow-context'

const FOLLOW_PAUSE_MS = 4_000

export const useTranscriptSpeechFollow = ({
  viewportRef,
  centreRow,
  railTopInset,
  bottomInset,
  nativeBottom,
  handleRailScrollBeginDrag,
}: {
  viewportRef: RefObject<ElementRef<typeof View> | null>
  centreRow: (args: {
    rowId: string
    focusY?: number | undefined
    animated?: boolean | undefined
  }) => void
  railTopInset: number
  bottomInset: number
  nativeBottom: number
  handleRailScrollBeginDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) => void
}): {
  handleFollow: (request: ISpeechFollowRequest) => void
  handleScrollBeginDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) => void
} => {
  const followPausedUntil = useRef(0)
  const handleFollow = useCallback(
    ({ node, messageId, focusFraction }: ISpeechFollowRequest) => {
      const viewport = viewportRef.current
      if (node === null || viewport === null) return
      if (Date.now() < followPausedUntil.current) return
      node.measureInWindow((_x, top, _width, height) => {
        viewport.measureInWindow((_vx, vTop, _vw, vHeight) => {
          const visible = {
            top: vTop + railTopInset,
            bottom: vTop + vHeight - Math.max(bottomInset, nativeBottom),
          }
          if (
            followScrollOf({ block: { top, bottom: top + height }, visible }) === EFollowScroll.None
          )
            return
          centreRow({
            rowId: messageId,
            focusY: followFocusYOf({ height, fraction: focusFraction }),
            animated: true,
          })
        })
      })
    },
    [bottomInset, centreRow, nativeBottom, railTopInset, viewportRef],
  )
  const handleScrollBeginDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      followPausedUntil.current = Date.now() + FOLLOW_PAUSE_MS
      handleRailScrollBeginDrag(event)
    },
    [handleRailScrollBeginDrag],
  )
  return { handleFollow, handleScrollBeginDrag }
}
