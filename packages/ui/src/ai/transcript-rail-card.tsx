'use client'

import { useEffect, useRef, useState } from 'react'

import { Bubble, BubbleContent } from '#components/bubble'
import { cn } from '#lib/utils'

import { readingClasses } from '../tokens'
import { MessageResponse } from './message-response'
import { RAIL_CARD_MAX_HEIGHT_PX, railCardTopOf, railCardWidthOf } from './transcript-rail-layout'

const RAIL_CARD_FADE = '[mask-image:linear-gradient(to_bottom,black_calc(100%-4rem),transparent)]'

export interface TranscriptRailCardProps {
  index: number
  count: number
  pitch: number
  paneWidth: number
  paneHeight: number
  text: string
}

export function TranscriptRailCard({
  index,
  count,
  pitch,
  paneWidth,
  paneHeight,
  text,
}: TranscriptRailCardProps) {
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
          'max-h-[18rem] overflow-hidden rounded-xl',
          box.clipped ? RAIL_CARD_FADE : undefined,
        )}
      >
        <Bubble align="end" variant="muted">
          <BubbleContent className={readingClasses.body}>
            <MessageResponse breaks>{text}</MessageResponse>
          </BubbleContent>
        </Bubble>
      </div>
    </div>
  )
}
