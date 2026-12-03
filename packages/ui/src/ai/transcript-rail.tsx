'use client'

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'

import { cn } from '#lib/utils'

import {
  RAIL_DENSE_TICK_HEIGHT_PX,
  railDenseIndexOf,
  railDenseOf,
  railDenseTopOf,
  railFitHeightOf,
  railPitchOf,
  railTickWidthOf,
} from './transcript-rail-layout'

export interface TranscriptRailMark {
  key: string
  preview: string
}

export interface TranscriptRailProps {
  marks: readonly TranscriptRailMark[]
  visibleKeys: ReadonlySet<string>
  onJump: (key: string) => void
  className?: string
}

const RAIL_BASE_CLASS =
  'absolute top-1/2 left-[max(0.25rem,calc(50%-29.75rem))] z-20 hidden -translate-y-1/2'

const RAIL_TICK_CLASS = 'block rounded-full transition-[width] duration-150 ease-out'

const RAIL_PREVIEW_CLASS =
  'pointer-events-none absolute left-full z-30 ml-2 w-max max-w-[26rem] -translate-y-1/2 truncate rounded-xl bg-card px-3.5 py-2.5 text-sm text-foreground shadow-lg ring-1 ring-border'

function tickToneOf(args: { active: boolean; visible: boolean }): string {
  if (args.active) return 'bg-foreground'
  return args.visible ? 'bg-muted-foreground/80' : 'bg-muted-foreground/35'
}

function RailPreview({ preview, top }: { preview: string; top: number | null }) {
  return (
    <div
      className={cn(RAIL_PREVIEW_CLASS, top === null ? 'top-1/2' : 'top-0')}
      style={top === null ? undefined : { top }}
    >
      {preview}
    </div>
  )
}

export function TranscriptRail({ marks, visibleKeys, onJump, className }: TranscriptRailProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const [viewportHeight, setViewportHeight] = useState(0)
  const railRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const viewport = railRef.current?.parentElement
    if (viewport === null || viewport === undefined) return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry !== undefined) setViewportHeight(entry.contentRect.height)
    })
    observer.observe(viewport)
    setViewportHeight(viewport.getBoundingClientRect().height)
    return () => observer.disconnect()
  }, [])

  if (marks.length < 2) return null

  const hoveredIndex = marks.findIndex((mark) => mark.key === hoveredKey)
  const activeIndex = hoveredIndex < 0 ? null : hoveredIndex

  if (railDenseOf({ count: marks.length, viewportHeight })) {
    const railHeight = railFitHeightOf({ viewportHeight })
    const activeMark = activeIndex === null ? undefined : marks[activeIndex]
    const indexAtPointer = (event: PointerEvent<HTMLDivElement>): number => {
      const rect = event.currentTarget.getBoundingClientRect()
      return railDenseIndexOf({
        offsetY: event.clientY - rect.top,
        count: marks.length,
        height: rect.height,
      })
    }
    const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
      setHoveredKey(marks[indexAtPointer(event)]?.key ?? null)
    }
    const handleClick = (event: PointerEvent<HTMLDivElement>): void => {
      const mark = marks[indexAtPointer(event)]
      if (mark !== undefined) onJump(mark.key)
    }
    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        const from = activeIndex ?? (step > 0 ? -1 : marks.length)
        const next = Math.min(marks.length - 1, Math.max(0, from + step))
        setHoveredKey(marks[next]?.key ?? null)
        return
      }
      if (event.key !== 'Enter' || activeMark === undefined) return
      event.preventDefault()
      onJump(activeMark.key)
    }

    return (
      <div
        ref={railRef}
        data-slot="transcript-rail"
        data-dense=""
        role="slider"
        tabIndex={0}
        aria-label={activeMark?.preview ?? 'Message marks'}
        aria-orientation="vertical"
        aria-valuemin={1}
        aria-valuemax={marks.length}
        aria-valuenow={(activeIndex ?? 0) + 1}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoveredKey(null)}
        onClick={handleClick}
        onFocus={() => {
          if (activeIndex === null) setHoveredKey(marks[0]?.key ?? null)
        }}
        onBlur={() => setHoveredKey(null)}
        onKeyDown={handleKeyDown}
        className={cn(
          RAIL_BASE_CLASS,
          'w-11 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring @min-[60rem]:block',
          className,
        )}
        style={{ height: railHeight }}
      >
        {marks.map((mark, index) => (
          <span
            key={mark.key}
            className={cn(
              RAIL_TICK_CLASS,
              'pointer-events-none absolute left-0',
              tickToneOf({ active: index === activeIndex, visible: visibleKeys.has(mark.key) }),
            )}
            style={{
              height: RAIL_DENSE_TICK_HEIGHT_PX,
              top: railDenseTopOf({ index, count: marks.length, height: railHeight }),
              width: railTickWidthOf({ index, hoveredIndex: activeIndex }),
            }}
          />
        ))}
        {activeMark === undefined ? null : (
          <RailPreview
            preview={activeMark.preview}
            top={railDenseTopOf({
              index: activeIndex ?? 0,
              count: marks.length,
              height: railHeight,
            })}
          />
        )}
      </div>
    )
  }

  const pitch = railPitchOf({ count: marks.length, viewportHeight })

  return (
    <div
      ref={railRef}
      data-slot="transcript-rail"
      className={cn(RAIL_BASE_CLASS, 'flex-col @min-[60rem]:flex', className)}
    >
      {marks.map((mark, index) => (
        <div key={mark.key} className="relative flex items-center" style={{ height: pitch }}>
          <button
            type="button"
            aria-label={mark.preview}
            onClick={() => onJump(mark.key)}
            onMouseEnter={() => setHoveredKey(mark.key)}
            onMouseLeave={() => setHoveredKey(null)}
            onFocus={() => setHoveredKey(mark.key)}
            onBlur={() => setHoveredKey(null)}
            className="flex h-full w-11 cursor-pointer items-center"
          >
            <span
              className={cn(
                RAIL_TICK_CLASS,
                tickToneOf({ active: index === activeIndex, visible: visibleKeys.has(mark.key) }),
              )}
              style={{ width: railTickWidthOf({ index, hoveredIndex: activeIndex }) }}
            />
          </button>
          {index === activeIndex ? <RailPreview preview={mark.preview} top={null} /> : null}
        </div>
      ))}
    </div>
  )
}
