'use client'

import { useSortable } from '@dnd-kit/react/sortable'
import { ChevronRight, CircleDot, GitPullRequest } from 'lucide-react'
import Link from 'next/link'

import { BACKLOG_STATE_WORD } from '@dltech/atlas-client/backlog'
import { EBacklogState } from '@dltech/atlas-core'
import type { BacklogItemSummary, BacklogSessionLink } from '@dltech/atlas-protocol'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { sessionHref } from '@/features/shell/session-rows'

const workerOf = (item: BacklogItemSummary): BacklogSessionLink | null => {
  if (item.sessionId !== null) return { sessionId: item.sessionId, title: item.holderTitle }
  return item.sessions.worked
}

const capitalized = (word: string): string => `${word.charAt(0).toUpperCase()}${word.slice(1)}`

function RankedState({ item }: { item: BacklogItemSummary }) {
  if (item.state === EBacklogState.Found) return null
  const review = item.state === EBacklogState.InReview
  const Icon = review ? GitPullRequest : CircleDot
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-[13px]">
      <Icon
        aria-hidden
        className={review ? 'size-4 text-pr-open' : 'size-3.5 text-clay-500 dark:text-clay-400'}
      />
      <span className={review ? 'max-sm:sr-only' : undefined}>
        {capitalized(BACKLOG_STATE_WORD[item.state])}
      </span>
      {review && item.pullRequest !== null ? <span>#{item.pullRequest.number}</span> : null}
    </span>
  )
}

export function BacklogRankedRow({
  item,
  index,
  showJob,
  onOpen,
}: {
  item: BacklogItemSummary
  index: number
  showJob: boolean
  onOpen: (number: number) => void
}) {
  const sortable = useSortable({ id: item.number, index })
  const worker = workerOf(item)
  const job = showJob ? item.routineName : null
  const handleOpen = () => onOpen(item.number)
  return (
    <li
      ref={sortable.ref}
      data-backlog-item={item.number}
      className={cn(
        'relative flex min-h-11 items-center gap-3 rounded-md py-2.5 hover:bg-secondary',
        sortable.isDragging && 'bg-muted shadow-lg ring-1 ring-primary/30',
      )}
    >
      <button
        ref={sortable.handleRef}
        type="button"
        aria-label={`Reorder ${item.title}, number ${index + 1}`}
        className="relative z-10 w-4 shrink-0 cursor-grab touch-none self-stretch rounded-sm text-center text-xs text-foreground/70 tabular-nums outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      >
        {index + 1}
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-1 sm:gap-0.5">
        <button
          type="button"
          onClick={handleOpen}
          className="text-left outline-hidden wrap-anywhere after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {item.title}
        </button>
        {job === null && worker === null ? null : (
          <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] text-foreground/70">
            {job === null ? null : <span className="truncate">{job}</span>}
            {worker === null ? null : (
              <>
                {job === null ? null : <span aria-hidden>·</span>}
                <Link
                  href={sessionHref(worker.sessionId)}
                  className="relative z-10 truncate rounded-sm underline-offset-2 outline-hidden hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Session: {worker.title ?? 'Untitled session'}
                </Link>
              </>
            )}
          </p>
        )}
      </div>
      <RankedState item={item} />
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </li>
  )
}
