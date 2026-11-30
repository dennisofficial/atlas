'use client'

import { useState, type ReactNode } from 'react'

import { WorkedDivider } from '@dltech/atlas-ui/ai/worked-divider'
import { formatElapsed } from '@dltech/atlas-client/transcript'

import type { TurnFold } from '../data/turn-fold'
import type { TranscriptResume } from './stopped-line'
import { SegmentView } from './transcript-segment'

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
  const handleToggle = () => setOpen((value) => !value)
  const duration = formatElapsed(fold.durationMs)
  return (
    <>
      <WorkedDivider
        duration={duration}
        {...(fold.files === null ? {} : { files: fold.files })}
        marker={marker}
        open={open}
        onToggle={handleToggle}
      />
      {open
        ? fold.body.map((segment) => (
            <SegmentView
              key={segment.id}
              segment={segment}
              now={now}
              onOpenChanges={onOpenChanges}
              resume={resume}
            />
          ))
        : null}
    </>
  )
}
