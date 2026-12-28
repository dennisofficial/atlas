'use client'

import {
  GitMergeIcon,
  GitPullRequestClosedIcon,
  GitPullRequestDraftIcon,
  GitPullRequestIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@dltech/atlas-ui/components/tooltip'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { Row } from '@/features/sessions/panel/details/rows'

import { ChecksTally } from '../../checks-tally'
import { PullRequestMergeMarker, mergeMarkerOf } from '../../pull-request-merge-marker'
import type { PullRequestRow } from '@dltech/atlas-session-details'

const STATE_ICON: Record<string, { icon: LucideIcon; tone: string; label: string }> = {
  open: { icon: GitPullRequestIcon, tone: 'text-pr-open', label: 'Open' },
  draft: {
    icon: GitPullRequestDraftIcon,
    tone: 'text-pr-draft',
    label: 'Draft',
  },
  merged: { icon: GitMergeIcon, tone: 'text-pr-merged', label: 'Merged' },
  closed: {
    icon: GitPullRequestClosedIcon,
    tone: 'text-pr-closed',
    label: 'Closed',
  },
}

function StateIcon({ state, queued }: { state: string | undefined; queued: boolean }) {
  const entry = state === undefined ? undefined : STATE_ICON[state]
  const settled = state === 'merged' || state === 'closed'
  const tone = queued && !settled ? 'text-pr-queued' : entry?.tone
  const Icon = entry?.icon ?? GitPullRequestIcon
  return (
    <Icon
      role="img"
      aria-label={entry?.label ?? 'Pull request'}
      className={cn('size-3.5 shrink-0', tone ?? 'text-muted-foreground')}
    />
  )
}

function ConflictIndicator() {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex items-center text-warning" />}>
        <TriangleAlertIcon role="img" aria-label="Merge conflicts" className="size-3 shrink-0" />
      </TooltipTrigger>
      <TooltipContent side="bottom">Merge conflicts</TooltipContent>
    </Tooltip>
  )
}

function ChecksAndConflicts({ row }: { row: PullRequestRow }) {
  const marker = mergeMarkerOf(row) !== undefined
  if (row.checks === undefined && !row.conflicts && !marker) return null
  return (
    <span className="inline-flex items-center justify-end gap-1.5 text-xs">
      <PullRequestMergeMarker entry={row} />
      {row.checks === undefined ? null : <ChecksTally checks={row.checks} />}
      {row.conflicts ? <ConflictIndicator /> : null}
    </span>
  )
}

function PullRequestLink({ row }: { row: PullRequestRow }) {
  return (
    <a
      href={row.url}
      target="_blank"
      rel="noreferrer"
      title={row.title}
      className="truncate rounded-sm outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {row.title === undefined ? (
        <span className="tabular-nums">{row.label}</span>
      ) : (
        <>
          <span className="tabular-nums text-muted-foreground">{row.label}</span> {row.title}
        </>
      )}
    </a>
  )
}

export function PullRequestRowItem(props: {
  row: PullRequestRow
  checkoutBranch?: string
  bell?: ReactNode
  watching?: boolean
}) {
  const { row } = props
  const branchShown = row.branch !== props.checkoutBranch
  return (
    <Row
      leading={<StateIcon state={row.state} queued={row.mergeQueued} />}
      title={
        <span className="flex min-w-0 items-baseline gap-1.5">
          <PullRequestLink row={row} />
          {row.polled ? (
            <span className="shrink-0 text-xs text-muted-foreground">polled</span>
          ) : null}
        </span>
      }
      meta={
        branchShown || row.via !== undefined ? (
          <>
            {branchShown ? <span className="block truncate font-mono">{row.branch}</span> : null}
            {row.via === undefined ? null : <span className="block truncate">{row.via}</span>}
          </>
        ) : undefined
      }
      trailing={<ChecksAndConflicts row={row} />}
      actions={props.bell}
      actionsVisible={props.watching}
    />
  )
}
