import type { ScrollBoxRenderable } from '@opentui/core'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import { steppedMarkKey, type EPromptStep, type PromptMark } from '@dltech/atlas-client/transcript'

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
      tick.inView === other.inView
    )
  })

/**
 * Where each operator block sits in the scroll content, read from the renderables that hold them.
 * A windowed transcript unmounts the far blocks, so their offset comes from the entry layout the
 * spacers are sized with — the two agree on the scroll extent the ticks are placed against.
 */
export function useTranscriptRail(args: {
  marks: readonly PromptMark[]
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

  const placed = useRef<{ marks: readonly PromptMark[]; offsets: readonly number[] }>({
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
    const missing: string[] = []
    const mounted = marks.current.map((mark) => {
      const child = box.content.findDescendantById(mark.key)
      if (child === undefined) {
        missing.push(mark.key)
        return null
      }
      return Math.max(0, scrollTop + child.y - viewportTop)
    })
    const estimated = offsetsOf.current?.(missing) ?? []

    const placedMarks: PromptMark[] = []
    const placedOffsets: number[] = []
    let next = 0
    marks.current.forEach((mark, index) => {
      const mountedOffset = mounted[index]
      const offset = mountedOffset === null ? estimated[next++] : mountedOffset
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
