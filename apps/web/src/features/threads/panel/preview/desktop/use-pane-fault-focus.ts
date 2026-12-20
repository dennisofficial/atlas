'use client'

import { useEffect } from 'react'

const focusIsUnowned = (view: Document): boolean =>
  view.activeElement === null || view.activeElement === view.body

export function usePaneFaultFocus(args: { slot: HTMLElement | null; faulted: boolean }): void {
  const { slot, faulted } = args
  useEffect(() => {
    if (!faulted || slot === null) return
    const view = slot.ownerDocument
    const win = view.defaultView
    if (win === null || view.hasFocus()) return
    const handleFocus = () => {
      if (!slot.isConnected || slot.getClientRects().length === 0) return
      if (!focusIsUnowned(view)) return
      slot.focus({ preventScroll: true })
    }
    win.addEventListener('focus', handleFocus, { once: true })
    return () => win.removeEventListener('focus', handleFocus)
  }, [faulted, slot])
}
