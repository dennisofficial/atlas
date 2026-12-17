'use client'

import { useEffect } from 'react'

import { paneBridge, paneNativeEvents } from '@/features/threads/panel/preview/desktop/pane-client'
import { paneRadiusOf } from '@/features/threads/panel/preview/desktop/pane-geometry'
import { claimPaneOverlay } from '@/features/threads/panel/preview/desktop/pane-overlay'
import { EPaneMode, usePaneMode } from '@/features/threads/panel/preview/desktop/use-pane-mode'

import { floatingLayers } from './browser-floats'
import { currentPointer, subscribePointer } from './browser-pointer-store'
import {
  type HoleRect,
  APP_ROOT_SELECTOR,
  SLOT_SELECTOR,
  clipPathOf,
  holePathOf,
  openOverlayAboveSlotOf,
} from './browser-hole'

const SOURCE = 'root-overlay'

type SavedStyle = { value: string; priority: string }
type OverlayTarget = { id: string | null; open: boolean; regions?: HoleRect[] | undefined }

const savedStyleOf = (args: { style: CSSStyleDeclaration; property: string }): SavedStyle => ({
  value: args.style.getPropertyValue(args.property),
  priority: args.style.getPropertyPriority(args.property),
})

export function BrowserOverlay() {
  const mode = usePaneMode()
  useEffect(() => {
    if (mode !== EPaneMode.Shell) return
    const modern = paneNativeEvents()
    const supportsFloats = modern && paneBridge()?.paneInputRegions === true
    let targets = new Set<Element>()
    let animation: number | undefined
    const clipped = new Map<HTMLElement, SavedStyle>()
    const backgrounds = new Map<HTMLElement, SavedStyle>()
    const frames = new Set<number>()
    let desired: OverlayTarget = { id: null, open: false }
    let claimedId: string | null = null
    let slot: Element | null = null
    let slotObserver: ResizeObserver | undefined
    let revision = 0
    let stopped = false
    let pointerId: string | null = null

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
      const surfaces = new Set<Element>()
      if (!root.contains(element)) {
        for (const child of root.children) if (!targets.has(child)) surfaces.add(child)
      }
      let ancestor = element.parentElement
      while (ancestor !== null && ancestor !== root && ancestor !== document.body) {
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
      const blocking =
        id !== null &&
        openOverlayAboveSlotOf({
          view: document,
          containsSlot: (overlay) =>
            overlay instanceof Element && found !== null && overlay.contains(found),
        }) !== null
      const floating = supportsFloats && found !== null ? floatingLayers(found) : undefined
      const held = currentPointer()
      const cursor = supportsFloats && held !== null && held.id === id ? held : null
      const regions =
        blocking || found === null
          ? undefined
          : floating?.regions !== undefined
            ? floating.regions
            : cursor === null
              ? undefined
              : []
      const open = blocking || regions !== undefined
      const nextTargets = floating?.targets ?? new Set<Element>()
      if (found) nextTargets.add(found)
      if (nextTargets.size && !slotObserver) slotObserver = new ResizeObserver(sync)
      for (const target of targets) if (!nextTargets.has(target)) slotObserver?.unobserve(target)
      for (const target of nextTargets) if (!targets.has(target)) slotObserver?.observe(target)
      targets = nextTargets
      if (floating?.moving && animation === undefined) {
        animation = window.requestAnimationFrame(() => {
          animation = undefined
          sync()
        })
      }
      if (found !== slot) {
        restore()
        slot = found
      }
      if (modern && open && slot !== null) paintHole(slot)
      if (desired.id === id && desired.open === open) {
        desired.regions = regions
        if (open && claimedId === id && id !== null) {
          void claimPaneOverlay({ id, source: SOURCE, open, regions })
        }
        return
      }
      desired = { id, open, regions }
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
        void claimPaneOverlay({ id, source: SOURCE, open: true, regions: desired.regions }).then(
          (accepted) => {
            if (!accepted && revision === current) restore()
          },
        )
        if (previous !== null && previous !== id) {
          void claimPaneOverlay({ id: previous, source: SOURCE, open: false })
        }
      }
      if (modern) afterPaint(raise)
      else raise()
    }

    const handlePointer = () => {
      const next = currentPointer()?.id ?? null
      if (next === pointerId) return
      pointerId = next
      sync()
    }
    const unwatchPointer = subscribePointer(handlePointer)
    const mutations = new MutationObserver((entries) => {
      if (
        entries.some(
          (entry) =>
            entry.attributeName !== 'style' ||
            (entry.target instanceof Element && targets.has(entry.target)),
        )
      )
        sync()
    })
    mutations.observe(document.documentElement, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: [
        'data-open',
        'data-state',
        'data-closed',
        'hidden',
        'inert',
        'data-native-browser-slot',
        'class',
        'style',
      ],
    })
    document.addEventListener('transitionrun', sync, true)
    document.addEventListener('animationstart', sync, true)
    window.addEventListener('resize', sync)
    document.addEventListener('scroll', sync, true)
    sync()

    return () => {
      stopped = true
      revision += 1
      mutations.disconnect()
      unwatchPointer()
      slotObserver?.disconnect()
      cancelFrames()
      if (animation !== undefined) window.cancelAnimationFrame(animation)
      document.removeEventListener('transitionrun', sync, true)
      document.removeEventListener('animationstart', sync, true)
      window.removeEventListener('resize', sync)
      document.removeEventListener('scroll', sync, true)
      if (claimedId === null) restore()
      else void claimPaneOverlay({ id: claimedId, source: SOURCE, open: false }).then(restore)
    }
  }, [mode])
  return null
}
