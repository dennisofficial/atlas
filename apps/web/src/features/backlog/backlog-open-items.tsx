'use client'

import { DragDropProvider, type DragEndEvent } from '@dnd-kit/react'
import { isSortable } from '@dnd-kit/react/sortable'
import type { ReactNode } from 'react'
import { toast } from 'sonner'

import { backlogMoveOf } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'

import { messageOf } from '@/features/threads/data/message-of'

import type { BacklogListScope } from './backlog-list-parts'
import { useMoveBacklogItem } from './data/backlog-api'

const handleMoveFailure = (failure: unknown) => toast.error(messageOf(failure))

export function BacklogOpenItems({
  scope,
  items,
  className,
  children,
}: {
  scope: BacklogListScope
  items: readonly BacklogItemSummary[]
  className: string
  children: (item: BacklogItemSummary, index: number) => ReactNode
}) {
  const move = useMoveBacklogItem({ scope, onFailure: handleMoveFailure })
  const handleDragEnd = (event: DragEndEvent) => {
    const { source } = event.operation
    if (event.canceled || !isSortable(source)) return
    const numbers = items.map((item) => item.number)
    const moved = backlogMoveOf({ numbers, number: Number(source.id), to: source.index })
    if (moved !== undefined) move.mutate(moved)
  }
  return (
    <DragDropProvider onDragEnd={handleDragEnd}>
      <ol className={className}>{items.map(children)}</ol>
    </DragDropProvider>
  )
}
