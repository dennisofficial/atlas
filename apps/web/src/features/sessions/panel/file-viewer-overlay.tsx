'use client'

import { type AnimationEvent, type RefObject, useEffect, useRef, useState } from 'react'

export const PREFERS_REDUCED_MOTION = (): boolean =>
  typeof window === 'undefined' ||
  typeof window.matchMedia !== 'function' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const ENTER_MOTION =
  'animate-in fade-in-0 zoom-in-[0.98] slide-in-from-right-4 duration-200 ease-out motion-reduce:animate-none'
export const EXIT_MOTION =
  'animate-out fade-out-0 zoom-out-[0.98] slide-out-to-right-4 duration-150 ease-in fill-mode-forwards'

export function useLeavingTarget<T>(target: T | undefined): {
  shown: T | undefined
  leaving: boolean
  handleLeft: (event: AnimationEvent) => void
} {
  const [held, setHeld] = useState(target)
  if (target !== undefined && target !== held) setHeld(target)
  if (target === undefined && held !== undefined && PREFERS_REDUCED_MOTION()) setHeld(undefined)
  const leaving = target === undefined && held !== undefined
  const handleLeft = (event: AnimationEvent) => {
    if (leaving && event.target === event.currentTarget) setHeld(undefined)
  }
  return { shown: target ?? held, leaving, handleLeft }
}

export function useViewerFocus(args: {
  target: unknown
  dialog: RefObject<HTMLElement | null>
}): void {
  const { target, dialog } = args
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (target === undefined) {
      opener.current?.focus()
      opener.current = null
      return
    }
    const active = document.activeElement
    const element = dialog.current
    if (active instanceof HTMLElement && element !== null && !element.contains(active)) {
      opener.current = active
    }
    element?.focus()
  }, [target, dialog])
  useEffect(
    () => () => {
      opener.current?.focus()
      opener.current = null
    },
    [],
  )
}
