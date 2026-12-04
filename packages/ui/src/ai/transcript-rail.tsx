'use client'

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'

import { Bubble, BubbleContent } from '#components/bubble'
import { cn } from '#lib/utils'

import { readingClasses } from '../tokens'
import { MessageResponse } from './message-response'
import {
  RAIL_CARD_MAX_HEIGHT_PX,
  RAIL_EDGE_INSET_PX,
  RAIL_TICK_HEIGHT_PX,
  railCardTopOf,
  railCardWidthOf,
  railFitsInPane,
  railNearestIndexOf,
  railTickCentreTopOf,
  railTickHeightOf,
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
  positions: readonly number[]
  onJump: (key: string) => void
  topInset?: string
  className?: string
}

const RAIL_TICK_CLASS = 'block rounded-full transition-[width,height,opacity] duration-150 ease-out'

interface RailCardProps {
  tickTop: number
  railHeight: number
  paneWidth: number
  text: string
}

function RailCard({ tickTop, railHeight, paneWidth, text }: RailCardProps) {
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
      className="pointer-events-none absolute right-full z-30 mr-2"
      style={{
        top: railCardTopOf({ tickTop, railHeight, cardHeight: box.height }),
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

const railTopOf = (topInset: string | undefined): string =>
  topInset === undefined ? `${RAIL_EDGE_INSET_PX}px` : `calc(${topInset} + ${RAIL_EDGE_INSET_PX}px)`

export function TranscriptRail({
  marks,
  focus,
  positions,
  onJump,
  topInset,
  className,
}: TranscriptRailProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const [paneWidth, setPaneWidth] = useState(0)
  const [railHeight, setRailHeight] = useState(0)
  const [railNode, setRailNode] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    const viewport = railNode?.parentElement
    if (railNode === null || viewport === null || viewport === undefined) return
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === viewport) setPaneWidth(entry.contentRect.width)
        if (entry.target === railNode) setRailHeight(entry.contentRect.height)
      }
    })
    observer.observe(viewport)
    observer.observe(railNode)
    setPaneWidth(viewport.getBoundingClientRect().width)
    setRailHeight(railNode.getBoundingClientRect().height)
    return () => observer.disconnect()
  }, [railNode])

  if (marks.length === 0) return null

  const fits = railFitsInPane({ paneWidth })
  const hoveredIndex = marks.findIndex((mark) => mark.key === hoveredKey)
  const activeIndex = hoveredIndex < 0 ? null : hoveredIndex
  const active = activeIndex === null ? undefined : marks[activeIndex]
  const activeTop =
    activeIndex === null
      ? 0
      : railTickCentreTopOf({
          position: positions[activeIndex] ?? 0,
          railHeight,
          height: RAIL_TICK_HEIGHT_PX,
        })

  const indexAtPointer = (event: PointerEvent<HTMLDivElement>): number | undefined => {
    const rect = event.currentTarget.getBoundingClientRect()
    return railNearestIndexOf({
      positions,
      offsetY: event.clientY - rect.top,
      railHeight: rect.height,
    })
  }
  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const index = indexAtPointer(event)
    setHoveredKey(index === undefined ? null : (marks[index]?.key ?? null))
  }
  const handleClick = (event: PointerEvent<HTMLDivElement>): void => {
    const index = indexAtPointer(event)
    if (index === undefined) return
    const mark = marks[index]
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
      ref={setRailNode}
      data-slot="transcript-rail"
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
        'absolute bottom-2 right-3 z-20 w-7 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring',
        fits ? 'block' : 'hidden',
        className,
      )}
      style={{ top: railTopOf(topInset) }}
    >
      {marks.map((mark, index) => {
        const height = railTickHeightOf({ index, hoveredIndex: activeIndex })
        return (
          <span
            key={mark.key}
            className={cn(
              RAIL_TICK_CLASS,
              'pointer-events-none absolute right-0',
              index === activeIndex ? 'bg-foreground' : 'bg-muted-foreground',
            )}
            style={{
              height,
              top: railTickCentreTopOf({
                position: positions[index] ?? 0,
                railHeight,
                height,
              }),
              width: railTickWidthOf({ index, hoveredIndex: activeIndex }),
              opacity: index === activeIndex ? 1 : railTickOpacityOf({ focus: focus[index] ?? 0 }),
            }}
          />
        )
      })}
      {active === undefined || activeIndex === null ? null : (
        <RailCard
          key={active.key}
          tickTop={activeTop}
          railHeight={railHeight}
          paneWidth={paneWidth}
          text={active.text}
        />
      )}
    </div>
  )
}
