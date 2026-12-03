import type { ScrollBoxRenderable } from '@opentui/core'
import type { RailPromptMark } from '@dltech/atlas-client/stream'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import { steppedMarkKey, type EPromptStep } from '@dltech/atlas-client/transcript'

import { railTicksOf, type RailTick } from '../rail-ticks'

export type TranscriptRailView = {
  rows: number
  ticks: readonly RailTick[]
  handleStep: (step: EPromptStep) => void
  handleTick: () => void
}

type Measured = {
  rows: number
  ticks: readonly RailTick[]
}

const NOTHING: Measured = { rows: 0, ticks: [] }

const sameTicks = (left: readonly RailTick[], right: readonly RailTick[]): boolean =>
  left.length === right.length &&
  left.every((tick, index) => {
    const other = right[index]
    return (
      other !== undefined &&
      tick.key === other.key &&
      tick.row === other.row &&
      tick.colour === other.colour
    )
  })

export function useTranscriptRail(args: {
  marks: readonly RailPromptMark[]
  scroller: RefObject<ScrollBoxRenderable | null>
  offsetsOf?: ((keys: readonly string[]) => readonly (number | null)[]) | undefined
  onJumpTo: (key: string) => void
}): TranscriptRailView {
  const [measured, setMeasured] = useState<Measured>(NOTHING)
  const marks = useRef(args.marks)
  marks.current = args.marks
  const offsetsOf = useRef(args.offsetsOf)
  offsetsOf.current = args.offsetsOf
  const onJumpTo = useRef(args.onJumpTo)
  onJumpTo.current = args.onJumpTo

  const placed = useRef<{ marks: readonly RailPromptMark[]; offsets: readonly number[] }>({
    marks: [],
    offsets: [],
  })
  const viewTop = useRef(0)

  const measure = useCallback(() => {
    const box = args.scroller.current
    if (box === null) return

    const rows = box.viewport.height
    if (rows <= 0) return

    const scrollTop = box.scrollTop
    const viewportTop = box.viewport.y
    const mountedById = new Map<string, number>()
    for (const child of box.content.getChildren()) {
      const id = child.id
      if (id === '') continue
      mountedById.set(id, Math.max(0, scrollTop + child.y - viewportTop))
    }
    const missing: string[] = []
    const mounted = marks.current.map((mark) => {
      if (!mark.loaded) return null
      const offset = mountedById.get(mark.key)
      if (offset === undefined) {
        missing.push(mark.key)
        return null
      }
      return offset
    })
    const estimated = offsetsOf.current?.(missing) ?? []

    const placedMarks: RailPromptMark[] = []
    const placedOffsets: number[] = []
    const total = marks.current.length
    let next = 0
    marks.current.forEach((mark, index) => {
      if (!mark.loaded) {
        placedMarks.push(mark)
        placedOffsets.push(index - total)
        return
      }
      const offset = mounted[index] ?? estimated[next++]
      if (offset === null || offset === undefined) return
      placedMarks.push(mark)
      placedOffsets.push(offset)
    })

    placed.current = { marks: placedMarks, offsets: placedOffsets }
    viewTop.current = scrollTop

    const ticks = railTicksOf({
      marks: placedMarks,
      offsets: placedOffsets,
      total: Math.max(1, box.scrollHeight),
      scrollTop,
      rows,
    })
    setMeasured((current) =>
      current.rows === rows && sameTicks(current.ticks, ticks) ? current : { rows, ticks },
    )
  }, [args.scroller])

  useEffect(() => {
    measure()
  })

  const handleStep = useCallback((step: EPromptStep) => {
    const { marks: placedMarks, offsets } = placed.current
    const key = steppedMarkKey({ marks: placedMarks, offsets, viewTop: viewTop.current, step })
    if (key === undefined) return
    onJumpTo.current(key)
  }, [])

  return { rows: measured.rows, ticks: measured.ticks, handleStep, handleTick: measure }
}
