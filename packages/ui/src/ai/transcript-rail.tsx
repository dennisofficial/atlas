'use client'

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'

import { Bubble, BubbleContent } from '#components/bubble'
import { cn } from '#lib/utils'

import { readingClasses } from '../tokens'
import { MessageResponse } from './message-response'
import {
  RAIL_CARD_MAX_HEIGHT_PX,
  RAIL_DENSE_TICK_HEIGHT_PX,
  railCardTopOf,
  railCardWidthOf,
  railDenseIndexOf,
  railDenseOf,
  railDenseTopOf,
  railFitHeightOf,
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

const RAIL_TICK_CLASS = 'block rounded-full transition-[width,opacity] duration-150 ease-out'

const RAIL_PREVIEW_CLASS =
  'pointer-events-none absolute left-full z-30 ml-2 w-max max-w-[26rem] -translate-y-1/2 truncate rounded-xl bg-card px-3.5 py-2.5 text-sm text-foreground shadow-lg ring-1 ring-border'

function RailPreview({ preview, top }: { preview: string; top: number | null }) {
  return (
    <div
      data-slot="transcript-rail-card"
      className={cn(RAIL_PREVIEW_CLASS, top === null ? 'top-1/2' : 'top-0')}
      style={top === null ? undefined : { top }}
    >
      {preview}
    </div>
  )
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

  if (railDenseOf({ count: marks.length, viewportHeight: paneSize.height })) {
    const railHeight = railFitHeightOf({ viewportHeight: paneSize.height })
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
      if (event.key !== 'Enter' || active === undefined) return
      event.preventDefault()
      onJump(active.key)
    }

    return (
      <div
        ref={railRef}
        data-slot="transcript-rail"
        data-dense=""
        role="slider"
        tabIndex={0}
        aria-label={active?.preview ?? 'Message marks'}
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
          'absolute top-1/2 left-4 z-20 w-11 -translate-y-1/2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring',
          fits ? 'block' : 'hidden',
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
              index === activeIndex ? 'bg-foreground' : 'bg-muted-foreground',
            )}
            style={{
              height: RAIL_DENSE_TICK_HEIGHT_PX,
              top: railDenseTopOf({ index, count: marks.length, height: railHeight }),
              width: railTickWidthOf({ index, hoveredIndex: activeIndex }),
              opacity: index === activeIndex ? 1 : railTickOpacityOf({ focus: focus[index] ?? 0 }),
            }}
          />
        ))}
        {active === undefined ? null : (
          <RailPreview
            preview={active.preview}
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
                RAIL_TICK_CLASS,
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
