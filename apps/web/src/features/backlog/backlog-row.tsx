'use client'

import { useSortable } from '@dnd-kit/react/sortable'
import { GripVertical } from 'lucide-react'
import Link from 'next/link'
import type { Ref } from 'react'

import { backlogMetaOf } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { sessionHref } from '@/features/shell/session-rows'

import { BacklogStateWord } from './backlog-state'

type RowDrag = {
  rowRef: Ref<HTMLLIElement>
  handleRef: Ref<HTMLButtonElement>
  dragging: boolean
}

export function BacklogRow({
  item,
  onOpen,
  drag,
}: {
  item: BacklogItemSummary
  onOpen: (number: number) => void
  drag?: RowDrag | undefined
}) {
  const meta = backlogMetaOf(item)
  const worker = item.sessionId
  const handleOpen = () => onOpen(item.number)
  return (
    <li
      ref={drag?.rowRef}
      data-backlog-item={item.number}
      className={cn(
        'group/row flex items-start gap-2 bg-background px-3 py-2.5 transition-colors hover:bg-muted/50',
        drag?.dragging === true && 'bg-muted shadow-lg ring-1 ring-primary/30',
      )}
    >
      {drag === undefined ? null : (
        <button
          ref={drag.handleRef}
          type="button"
          aria-label={`Reorder ${item.title}`}
          className="-ml-1 flex h-5 w-4 shrink-0 cursor-grab touch-none items-center justify-center rounded-sm text-muted-foreground/50 outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <GripVertical className="size-3.5" aria-hidden />
        </button>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <button
          type="button"
          onClick={handleOpen}
          className="flex min-w-0 items-baseline gap-2 rounded-sm text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
            #{item.number}
          </span>
          <span className="line-clamp-2 min-w-0 text-sm font-medium wrap-break-word">
            {item.title}
          </span>
        </button>
        {meta.length === 0 && worker === null ? null : (
          <p className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            {meta.map((part) => (
              <span key={part} className="max-w-full truncate">
                {part}
              </span>
            ))}
            {worker === null ? null : (
              <Link
                href={sessionHref(worker)}
                className="max-w-full truncate underline-offset-2 hover:text-foreground hover:underline"
              >
                {item.holderTitle ?? 'Open session'}
              </Link>
            )}
          </p>
        )}
      </div>
      <BacklogStateWord state={item.state} className="h-5 shrink-0" />
    </li>
  )
}

export function SortableBacklogRow({
  item,
  index,
  onOpen,
}: {
  item: BacklogItemSummary
  index: number
  onOpen: (number: number) => void
}) {
  const sortable = useSortable({ id: item.number, index })
  return (
    <BacklogRow
      item={item}
      onOpen={onOpen}
      drag={{
        rowRef: sortable.ref,
        handleRef: sortable.handleRef,
        dragging: sortable.isDragging,
      }}
    />
  )
}
