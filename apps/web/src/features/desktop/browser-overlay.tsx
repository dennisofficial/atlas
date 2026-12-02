'use client'

import { useEffect } from 'react'

import { paneNativeEvents } from '@/features/threads/panel/preview/desktop/pane-client'
import { paneRadiusOf } from '@/features/threads/panel/preview/desktop/pane-geometry'
import { claimPaneOverlay } from '@/features/threads/panel/preview/desktop/pane-overlay'
import { EPaneMode, usePaneMode } from '@/features/threads/panel/preview/desktop/use-pane-mode'

import {
  APP_ROOT_SELECTOR,
  SLOT_SELECTOR,
  clipPathOf,
  holePathOf,
  openOverlayAboveSlotOf,
} from './browser-hole'

const SOURCE = 'root-overlay'

type SavedStyle = { value: string; priority: string }
type OverlayTarget = { id: string | null; open: boolean }

const savedStyleOf = (args: { style: CSSStyleDeclaration; property: string }): SavedStyle => ({
  value: args.style.getPropertyValue(args.property),
  priority: args.style.getPropertyPriority(args.property),
})

export function BrowserOverlay() {
  const mode = usePaneMode()
  useEffect(() => {
    if (mode !== EPaneMode.Shell) return
    const modern = paneNativeEvents()
    const clipped = new Map<HTMLElement, SavedStyle>()
    const backgrounds = new Map<HTMLElement, SavedStyle>()
    const frames = new Set<number>()
    let desired: OverlayTarget = { id: null, open: false }
    let claimedId: string | null = null
    let slot: Element | null = null
    let slotObserver: ResizeObserver | undefined
    let revision = 0
    let stopped = false

    const restore = () => {
      for (const [element, previous] of clipped) {
        element.style.setProperty('clip-path', previous.value, previous.priority)
      }
      for (const [element, previous] of backgrounds) {
        element.style.setProperty('background-color', previous.value, previous.priority)
      }
      clipped.clear()
      backgrounds.clear()
    }

    const paintHole = (element: Element) => {
      const root = document.querySelector(APP_ROOT_SELECTOR)
      if (root === null) return
      for (const background of [document.documentElement, document.body]) {
        if (!backgrounds.has(background)) {
          backgrounds.set(
            background,
            savedStyleOf({ style: background.style, property: 'background-color' }),
          )
        }
        background.style.setProperty('background-color', 'transparent', 'important')
      }
      const slotRect = element.getBoundingClientRect()
      const radius = element instanceof HTMLElement ? paneRadiusOf(element) : 0
      const surfaces = new Set(Array.from(root.children))
      let ancestor = element.parentElement
      while (ancestor !== null && ancestor !== document.body) {
        surfaces.add(ancestor)
        ancestor = ancestor.parentElement
      }
      for (const child of surfaces) {
        if (!(child instanceof HTMLElement)) continue
        if (!clipped.has(child)) {
          clipped.set(child, savedStyleOf({ style: child.style, property: 'clip-path' }))
        }
        const path = holePathOf({ slot: slotRect, host: child.getBoundingClientRect(), radius })
        child.style.setProperty('clip-path', clipPathOf(path), 'important')
      }
    }

    const cancelFrames = () => {
      for (const frame of frames) cancelAnimationFrame(frame)
      frames.clear()
    }

    const afterPaint = (run: () => void) => {
      const first = requestAnimationFrame(() => {
        frames.delete(first)
        const second = requestAnimationFrame(() => {
          frames.delete(second)
          run()
        })
        frames.add(second)
      })
      frames.add(first)
    }

    const sync = () => {
      if (stopped) return
      const found = document.querySelector(SLOT_SELECTOR)
      const id = found?.getAttribute('data-native-browser-slot') ?? null
      const open =
        id !== null &&
        openOverlayAboveSlotOf({
          view: document,
          containsSlot: (overlay) =>
            overlay instanceof Element && found !== null && overlay.contains(found),
        }) !== null
      if (found !== slot) {
        slotObserver?.disconnect()
        slot = found
        slotObserver = slot === null ? undefined : new ResizeObserver(sync)
        if (slot !== null) slotObserver?.observe(slot)
      }
      if (modern && open && slot !== null) paintHole(slot)
      if (desired.id === id && desired.open === open) return
      desired = { id, open }
      const current = ++revision
      cancelFrames()
      if (!open || id === null) {
        const previous = claimedId
        claimedId = null
        const released =
          previous === null
            ? Promise.resolve(true)
            : claimPaneOverlay({ id: previous, source: SOURCE, open: false })
        void released.then(() => {
          if (revision === current && !desired.open) restore()
        })
        return
      }
      const raise = () => {
        if (stopped || revision !== current) return
        const previous = claimedId
        claimedId = id
        void claimPaneOverlay({ id, source: SOURCE, open: true }).then((accepted) => {
          if (!accepted && revision === current) restore()
        })
        if (previous !== null && previous !== id) {
          void claimPaneOverlay({ id: previous, source: SOURCE, open: false })
        }
      }
      if (modern) afterPaint(raise)
      else raise()
    }

    const mutations = new MutationObserver(sync)
    mutations.observe(document.documentElement, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: [
        'data-open',
        'data-state',
        'data-closed',
        'hidden',
        'data-native-browser-slot',
        'class',
      ],
    })
    window.addEventListener('resize', sync)
    document.addEventListener('scroll', sync, true)
    sync()

    return () => {
      stopped = true
      revision += 1
      mutations.disconnect()
      slotObserver?.disconnect()
      cancelFrames()
      window.removeEventListener('resize', sync)
      document.removeEventListener('scroll', sync, true)
      if (claimedId === null) restore()
      else void claimPaneOverlay({ id: claimedId, source: SOURCE, open: false }).then(restore)
    }
  }, [mode])
  return null
}
