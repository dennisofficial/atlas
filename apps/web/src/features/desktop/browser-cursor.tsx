'use client'

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

import { EBrowserActivityKind, watchBrowserActivity } from './browser-activity'
import { EPointerPhase, POINTER_GLIDE_MS, type BrowserPointer } from './browser-pointer'
import { applyBrowserActivity, currentPointer, subscribePointer } from './browser-pointer-store'

const SLOT_SELECTOR = '[data-native-browser-slot]'

type Anchor = { left: number; top: number }

const serverPointer = () => null

const opacityOf = (phase: EPointerPhase): string => {
  if (phase === EPointerPhase.Dimmed) return 'opacity-60'
  if (phase === EPointerPhase.Leaving) return 'opacity-0'
  return 'opacity-100'
}

const slotOf = (id: string): Element | null =>
  [...document.querySelectorAll(SLOT_SELECTOR)].find(
    (element) => element.getAttribute('data-native-browser-slot') === id,
  ) ?? null

function AtlasPointer(props: { pointer: BrowserPointer; element: React.Ref<HTMLDivElement> }) {
  const { pointer } = props
  const pulsing = pointer.phase === EPointerPhase.Live && pointer.pulse > 0
  return (
    <div
      aria-hidden
      data-atlas-browser-cursor=""
      ref={props.element}
      className="pointer-events-none absolute left-0 top-0"
      style={{ transform: `translate(${pointer.x}px,${pointer.y}px)` }}
    >
      <div
        className={`transition-opacity duration-500 ease-out motion-reduce:transition-none ${opacityOf(pointer.phase)}`}
      >
        {pulsing ? (
          <span
            key={pointer.pulse}
            className="absolute -top-2 -left-2 size-4 rounded-full bg-indigo-500/40 motion-safe:animate-ping motion-safe:[animation-fill-mode:forwards] motion-safe:[animation-iteration-count:1]"
          />
        ) : null}
        <svg
          width="25"
          height="28"
          viewBox="0 0 25 28"
          className="absolute -top-0.5 -left-0.5 fill-indigo-600 drop-shadow-md"
        >
          <title>Atlas cursor</title>
          <path
            d="M2 3Q2 1 4 2L22 17Q24 19 21 19L13 19L8 25Q6 27 6 24Z"
            stroke="white"
            strokeWidth="1.7"
          />
        </svg>
        <span className="absolute top-5 left-5 rounded-full rounded-tl-sm bg-indigo-600 px-2.5 py-0.5 text-xs font-semibold text-white shadow-md">
          Atlas
        </span>
      </div>
    </div>
  )
}

export function BrowserCursor() {
  const pointer = useSyncExternalStore(subscribePointer, currentPointer, serverPointer)
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const element = useRef<HTMLDivElement>(null)
  const last = useRef<BrowserPointer | null>(null)

  useLayoutEffect(() => {
    const node = element.current
    if (pointer === null || node === null) return
    const from = last.current
    last.current = pointer
    if (from?.id !== pointer.id || (from.x === pointer.x && from.y === pointer.y)) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    node.animate?.(
      [{ transform: `translate(${from.x}px,${from.y}px)` }, { transform: node.style.transform }],
      { duration: POINTER_GLIDE_MS, easing: 'ease-in-out' },
    )
  }, [pointer, anchor])

  useEffect(
    () =>
      watchBrowserActivity({
        host: window,
        onActivity: (activity) => {
          if (activity.human || activity.kind === EBrowserActivityKind.Hide) last.current = null
          applyBrowserActivity(activity)
        },
      }),
    [],
  )

  useEffect(() => {
    if (pointer === null) {
      setAnchor(null)
      return
    }
    const id = pointer.id
    const measure = () => {
      const slot = slotOf(id)
      if (slot === null) {
        setAnchor(null)
        return
      }
      const { left, top, width, height } = slot.getBoundingClientRect()
      if (width === 0 || height === 0) {
        setAnchor(null)
        return
      }
      setAnchor((held) => (held?.left === left && held.top === top ? held : { left, top }))
    }
    measure()
    const slot = slotOf(id)
    const observer =
      slot === null || typeof ResizeObserver !== 'function' ? null : new ResizeObserver(measure)
    if (slot !== null) observer?.observe(slot)
    window.addEventListener('resize', measure)
    document.addEventListener('scroll', measure, true)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
      document.removeEventListener('scroll', measure, true)
    }
  }, [pointer?.id, pointer === null])

  if (pointer === null || anchor === null) return null
  return createPortal(
    <div
      aria-hidden
      data-atlas-browser-cursor=""
      className="pointer-events-none fixed z-50"
      style={{ left: anchor.left, top: anchor.top }}
    >
      <AtlasPointer pointer={pointer} element={element} />
    </div>,
    document.body,
  )
}
