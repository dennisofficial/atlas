'use client'

import { useEffect, useRef, useState } from 'react'

import { cn } from '#lib/utils'

import { railPitchOf, railTickWidthOf } from './transcript-rail-layout'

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

function RailPreview({ preview }: { preview: string }) {
  return (
    <div className="pointer-events-none absolute top-1/2 left-full z-30 ml-2 w-max max-w-[26rem] -translate-y-1/2 truncate rounded-xl bg-card px-3.5 py-2.5 text-sm text-foreground shadow-lg ring-1 ring-border">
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

  const pitch = railPitchOf({ count: marks.length, viewportHeight })
  const hoveredIndex = marks.findIndex((mark) => mark.key === hoveredKey)
  const activeIndex = hoveredIndex < 0 ? null : hoveredIndex

  return (
    <div
      ref={railRef}
      data-slot="transcript-rail"
      className={cn(
        'absolute top-1/2 left-[max(0.25rem,calc(50%-29.75rem))] z-20 hidden -translate-y-1/2 flex-col @min-[60rem]:flex',
        className,
      )}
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
                'block h-0.5 rounded-full transition-[width] duration-150 ease-out',
                index === activeIndex
                  ? 'bg-foreground'
                  : visibleKeys.has(mark.key)
                    ? 'bg-muted-foreground/80'
                    : 'bg-muted-foreground/35',
              )}
              style={{ width: railTickWidthOf({ index, hoveredIndex: activeIndex }) }}
            />
          </button>
          {index === activeIndex ? <RailPreview preview={mark.preview} /> : null}
        </div>
      ))}
    </div>
  )
}
