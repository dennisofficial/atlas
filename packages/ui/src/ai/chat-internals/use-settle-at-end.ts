import { useCallback, useLayoutEffect, useRef } from 'react'

export const SETTLE_CAP_FRAMES = 8
export const SETTLE_QUIET_FRAMES = 2
export const SETTLING_ATTRIBUTE = 'data-settling'

export function useSettleAtEnd({ hasContent }: { hasContent: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const settledRef = useRef(false)
  const quietFramesRef = useRef(0)
  const measuredRef = useRef(false)

  const noteResize = useCallback(() => {
    quietFramesRef.current = 0
    measuredRef.current = true
  }, [])

  useLayoutEffect(() => {
    if (!hasContent || settledRef.current) return
    measuredRef.current = false
    quietFramesRef.current = 0
    const root = rootRef.current
    root?.setAttribute(SETTLING_ATTRIBUTE, '')
    let frame = 0
    let framesLeft = SETTLE_CAP_FRAMES
    const handleFrame = () => {
      framesLeft -= 1
      quietFramesRef.current += 1
      const quiet = measuredRef.current && quietFramesRef.current >= SETTLE_QUIET_FRAMES
      if (quiet || framesLeft <= 0) {
        settledRef.current = true
        root?.removeAttribute(SETTLING_ATTRIBUTE)
        return
      }
      frame = requestAnimationFrame(handleFrame)
    }
    frame = requestAnimationFrame(handleFrame)
    return () => {
      cancelAnimationFrame(frame)
      root?.removeAttribute(SETTLING_ATTRIBUTE)
    }
  }, [hasContent])

  return { rootRef, noteResize }
}
