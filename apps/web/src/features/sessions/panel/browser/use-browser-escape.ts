'use client'

import { useEffect, type RefObject } from 'react'

export function useBrowserEscape(args: {
  rootRef: RefObject<HTMLElement | null>
  enabled: boolean
  activeId: string | undefined
  onStop: () => void
}): void {
  const { rootRef, enabled, activeId, onStop } = args
  useEffect(() => {
    const element = rootRef.current
    if (!enabled || element === null) return
    const view = element.ownerDocument
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.target instanceof Node) || !element.contains(event.target)) return
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      onStop()
    }
    view.addEventListener('keydown', handleKeyDown)
    return () => view.removeEventListener('keydown', handleKeyDown)
  }, [activeId, enabled, onStop, rootRef])
}
