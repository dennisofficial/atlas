'use client'

import { useEffect, useState, type ReactNode } from 'react'

import { RunCollapse } from '@dltech/atlas-ui/ai/run-collapse'
import { WorkedDivider } from '@dltech/atlas-ui/ai/worked-divider'
import { formatElapsed, turnFoldLabelText } from '@dltech/atlas-client/transcript'

import type { FoldRow, TurnFold } from '../data/turn-fold'
import { ESegmentKind } from '../data/transcript-turns'
import { StoppedLine, workResume, type TranscriptResume } from './stopped-line'
import { SegmentView } from './transcript-segment'
import { ToolRow } from './transcript-tool-row'
import { useFoldReveal } from './transcript-gallery'

function FoldRowView({
  row,
  now,
  onOpenChanges,
  resume,
}: {
  row: FoldRow
  now: number
  onOpenChanges: ((path: string) => void) | null
  resume: TranscriptResume | null
}) {
  if (row.kind === 'call') return <ToolRow call={row.call} onOpenChanges={onOpenChanges} />
  return (
    <SegmentView segment={row.segment} now={now} onOpenChanges={onOpenChanges} resume={resume} />
  )
}

export function EndedTurnFold({
  fold,
  marker,
  now,
  onOpenChanges,
  resume,
}: {
  fold: TurnFold
  marker: ReactNode
  now: number
  onOpenChanges: ((path: string) => void) | null
  resume: TranscriptResume | null
}) {
  const [open, setOpen] = useState(false)
  const reveal = useFoldReveal()
  useEffect(() => {
    if (reveal === null || !reveal.pending) return
    setOpen(true)
    reveal.settle()
  }, [reveal])
  const handleToggle = () => setOpen((value) => !value)
  const label = turnFoldLabelText({ label: fold.label, duration: formatElapsed(fold.durationMs) })
  const last = fold.body.at(-1)
  const stoppedResume =
    fold.endsOnStoppedWork && last?.kind === ESegmentKind.Work ? workResume(last.items) : null
  const foldedRows: FoldRow[] = fold.rows
  const shownRows: FoldRow[] = fold.body.map((segment) => ({ kind: 'segment', segment }))
  return (
    <>
      <WorkedDivider
        label={label}
        {...(fold.files === null ? {} : { files: fold.files })}
        marker={marker}
        open={open}
        onToggle={handleToggle}
      />
      {(open ? shownRows : foldedRows).map((row) => (
        <FoldRowView
          key={row.kind === 'call' ? row.call.id : row.segment.id}
          row={row}
          now={now}
          onOpenChanges={onOpenChanges}
          resume={resume}
        />
      ))}
      {open ? <RunCollapse onCollapse={handleToggle} /> : null}
      {open || !fold.endsOnStoppedWork ? null : (
        <StoppedLine resume={stoppedResume} action={resume} />
      )}
      {fold.visibleTail.map((segment) => (
        <SegmentView
          key={segment.id}
          segment={segment}
          now={now}
          onOpenChanges={onOpenChanges}
          resume={resume}
        />
      ))}
    </>
  )
}
