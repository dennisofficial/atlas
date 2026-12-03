'use client'

import { useEffect, useRef, useState } from 'react'

import { Bubble, BubbleContent } from '#components/bubble'
import { cn } from '#lib/utils'

import { readingClasses } from '../tokens'
import { MessageResponse } from './message-response'
import {
  RAIL_CARD_MAX_HEIGHT_PX,
  railCardTopOf,
  railCardWidthOf,
  railFitsInPane,
  railPitchOf,
  railTickOpacityOf,
  railTickWidthOf,
} from './transcript-rail-layout'

const RAIL_CARD_FADE = '[mask-image:linear-gradient(to_bottom,black_calc(100%-4rem),transparent)]'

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

interface RailCardProps {
  index: number
  count: number
  pitch: number
  paneWidth: number
  paneHeight: number
  text: string
}

function RailCard({ index, count, pitch, paneWidth, paneHeight, text }: RailCardProps) {
  const [box, setBox] = useState({ height: 0, clipped: false })
  const bodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const body = bodyRef.current
    if (body === null) return
    const note = () =>
      setBox((current) => {
        const height = Math.min(body.scrollHeight, RAIL_CARD_MAX_HEIGHT_PX)
        const clipped = body.scrollHeight > RAIL_CARD_MAX_HEIGHT_PX
        return current.height === height && current.clipped === clipped
          ? current
          : { height, clipped }
      })
    note()
    const observer = new ResizeObserver(note)
    observer.observe(body)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      data-slot="transcript-rail-card"
      className="pointer-events-none absolute left-full z-30 ml-2"
      style={{
        top: railCardTopOf({ index, count, pitch, paneHeight, cardHeight: box.height }),
        width: railCardWidthOf({ paneWidth }),
      }}
    >
      <div
        ref={bodyRef}
        data-clipped={box.clipped ? '' : undefined}
        className={cn(
          'max-h-[18rem] overflow-hidden rounded-xl shadow-lg',
          box.clipped ? RAIL_CARD_FADE : undefined,
        )}
      >
        <Bubble align="end" variant="muted" className="max-w-full">
          <BubbleContent className={readingClasses.body}>
            <MessageResponse breaks>{text}</MessageResponse>
          </BubbleContent>
        </Bubble>
      </div>
    </div>
  )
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
        <RailCard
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
