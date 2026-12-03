'use client'

import { useEffect, useRef, useState } from 'react'

import { cn } from '#lib/utils'

import { TranscriptRailCard } from './transcript-rail-card'
import {
  railFitsInPane,
  railPitchOf,
  railTickOpacityOf,
  railTickWidthOf,
} from './transcript-rail-layout'

export interface TranscriptRailMark {
  key: string
  preview: string
  text: string
}

export interface TranscriptRailProps {
  marks: readonly TranscriptRailMark[]
  focus: readonly number[]
  onJump: (key: string) => void
  className?: string
}

export function TranscriptRail({ marks, focus, onJump, className }: TranscriptRailProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const [paneSize, setPaneSize] = useState({ width: 0, height: 0 })
  const railRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const viewport = railRef.current?.parentElement
    if (viewport === null || viewport === undefined) return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry === undefined) return
      setPaneSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(viewport)
    const box = viewport.getBoundingClientRect()
    setPaneSize({ width: box.width, height: box.height })
    return () => observer.disconnect()
  }, [])

  if (marks.length < 2) return null

  const pitch = railPitchOf({ count: marks.length, viewportHeight: paneSize.height })
  const fits = railFitsInPane({ paneWidth: paneSize.width })
  const hoveredIndex = marks.findIndex((mark) => mark.key === hoveredKey)
  const activeIndex = hoveredIndex < 0 ? null : hoveredIndex
  const active = activeIndex === null ? undefined : marks[activeIndex]

  return (
    <div
      ref={railRef}
      data-slot="transcript-rail"
      className={cn(
        'absolute top-1/2 left-4 z-20 -translate-y-1/2 flex-col',
        fits ? 'flex' : 'hidden',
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
                'block h-0.5 rounded-full transition-[width,opacity] duration-150 ease-out',
                index === activeIndex ? 'bg-foreground' : 'bg-muted-foreground',
              )}
              style={{
                width: railTickWidthOf({ index, hoveredIndex: activeIndex }),
                opacity:
                  index === activeIndex ? 1 : railTickOpacityOf({ focus: focus[index] ?? 0 }),
              }}
            />
          </button>
        </div>
      ))}
      {active === undefined || activeIndex === null ? null : (
        <TranscriptRailCard
          key={active.key}
          index={activeIndex}
          count={marks.length}
          pitch={pitch}
          paneWidth={paneSize.width}
          paneHeight={paneSize.height}
          text={active.text}
        />
      )}
    </div>
  )
}
