'use client'

import type { ReactNode } from 'react'
import { LoaderCircleIcon } from 'lucide-react'

import { formatElapsed, turnFoldLabelText } from '@dltech/atlas-client/transcript'
import { ChatItem } from '@dltech/atlas-ui/ai/chat'
import { RunCollapse } from '@dltech/atlas-ui/ai/run-collapse'
import { WorkedDivider } from '@dltech/atlas-ui/ai/worked-divider'

import {
  absorbsShellEnding,
  type FoldedBackgroundRun,
  type PlacedSegment,
} from '../data/background-rows'
import { EFeedRow } from '../data/transcript-spawn-feed'
import { ESegmentKind, ETurnKind } from '../data/transcript-turns'
import type { FoldRow } from '../data/turn-fold'
import { StoppedLine, workResume, type TranscriptResume } from './stopped-line'
import { GalleryTurn } from './transcript-gallery'
import { SpawnGroupView } from './transcript-agents'
import { SegmentView } from './transcript-segment'
import { ToolRow } from './transcript-tool-row'

export type RenderFeedRow = (args: {
  row: FoldedBackgroundRun['rows'][number]
  expanded?: boolean
}) => ReactNode

const turnIdIn = (run: FoldedBackgroundRun): string => {
  const turn = run.rows.findLast(
    (row) => row.kind === EFeedRow.Turn && row.turn.kind === ETurnKind.Agent,
  )
  return turn !== undefined && turn.kind === EFeedRow.Turn ? turn.turn.id : run.id
}

export function BackgroundRunView({
  run,
  renderRow,
  now,
  onOpenAgent,
  onOpenChanges,
  resume,
  hint,
  open,
  onToggle,
}: {
  run: FoldedBackgroundRun
  renderRow: RenderFeedRow
  now: number
  onOpenAgent: ((id: string) => void) | null
  onOpenChanges: ((path: string) => void) | null
  resume: TranscriptResume | null
  hint?: string | undefined
  open: boolean
  onToggle: () => void
}): ReactNode {
  const turnId = turnIdIn(run)
  const { span } = run.fold
  const label = turnFoldLabelText({ label: span.label, duration: formatElapsed(span.durationMs) })
  const card =
    run.cards.length === 0 ? null : (
      <SpawnGroupView members={[...run.cards]} now={now} onOpenAgent={onOpenAgent} />
    )
  const live = run.running ? (hint ?? run.fold.live) : undefined
  const liveNode =
    live === undefined || live === '' ? null : (
      <span className="flex items-center gap-1.5 text-muted-foreground text-sm">
        <LoaderCircleIcon className="size-3.5 animate-spin" />
        {live}
      </span>
    )
  const turnIdOf = new Map(run.fold.body.map((placed) => [placed.segment.id, placed.turnId]))
  const filesProps = span.files === null ? {} : { files: span.files }
  const segmentNode = (placed: PlacedSegment) => (
    <GalleryTurn key={placed.segment.id} turnId={placed.turnId}>
      <SegmentView
        segment={placed.segment}
        now={now}
        onOpenChanges={onOpenChanges}
        resume={resume}
      />
    </GalleryTurn>
  )
  const foldRowNode = (row: FoldRow) =>
    row.kind === 'call' ? (
      <ToolRow key={row.call.id} call={row.call} onOpenChanges={onOpenChanges} />
    ) : (
      segmentNode({ turnId: turnIdOf.get(row.segment.id) ?? turnId, segment: row.segment })
    )
  if (open) {
    return [
      <ChatItem key={`work:${run.id}`} id={`work:${run.id}`}>
        <GalleryTurn turnId={turnId}>
          <WorkedDivider label={label} {...filesProps} open onToggle={onToggle} />
        </GalleryTurn>
      </ChatItem>,
      ...run.rows.map((row) => renderRow({ row, expanded: true })),
      <ChatItem key={`collapse:${run.id}`} id={`collapse:${run.id}`}>
        <RunCollapse onCollapse={onToggle} />
      </ChatItem>,
    ]
  }
  const last = run.fold.body.at(-1)?.segment
  const stoppedResume =
    span.endsOnStoppedWork && last?.kind === ESegmentKind.Work ? workResume(last.items) : null
  const stoppedNode =
    run.fold.hasWork && !run.running && span.endsOnStoppedWork ? (
      <StoppedLine resume={stoppedResume} action={resume} />
    ) : null
  const header =
    run.fold.hasWork || run.rows.some(absorbsShellEnding) ? (
      <WorkedDivider label={label} {...filesProps} open={false} onToggle={onToggle} />
    ) : null
  const body = run.fold.hasWork ? run.fold.rows.map(foldRowNode) : run.fold.body.map(segmentNode)
  const answer = run.fold.answer === undefined ? null : segmentNode(run.fold.answer)
  return [
    <ChatItem key={run.id} id={run.id}>
      <GalleryTurn turnId={turnId}>
        <div className="relative flex flex-col gap-4">
          {run.fold.hasWork && run.running ? (
            <div className="flex flex-col">
              {header}
              {liveNode}
              {body}
            </div>
          ) : (
            <>
              {header}
              {body}
              {liveNode}
              {stoppedNode}
            </>
          )}
          {card}
          {answer}
        </div>
      </GalleryTurn>
    </ChatItem>,
  ]
}
