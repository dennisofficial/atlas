'use client'

import { DragDropProvider, type DragEndEvent } from '@dnd-kit/react'
import { isSortable } from '@dnd-kit/react/sortable'
import { ChevronRight, FilterX, ListTodo, Plus } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { toast } from 'sonner'

import { backlogGroupsOf, backlogMoveOf, EBacklogGroup } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary, BacklogListOutput } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { QueryGate } from '@/features/settings/data/shared/query-gate'
import { messageOf } from '@/features/threads/data/message-of'

import { BacklogDecision } from './backlog-decision'
import { BacklogRow, SortableBacklogRow } from './backlog-row'
import { useClosedBacklog, useMoveBacklogItem, useOpenBacklog } from './data/backlog-api'

const LIST_CLASS = 'divide-y divide-border overflow-hidden rounded-xl border border-border'
const SKELETON_ROWS = [0, 1, 2]

type Scope = { projectId: string; routineId: string | null | undefined }
type Opening = { onOpen: (number: number) => void }

function ListSkeleton() {
  return (
    <div className={LIST_CLASS}>
      {SKELETON_ROWS.map((row) => (
        <div key={row} className="flex items-center justify-between gap-4 px-3 py-3">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-16" />
        </div>
      ))}
    </div>
  )
}

function Group({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-baseline gap-2 text-sm font-medium">
        {title}
        <span className="font-mono text-xs font-normal text-muted-foreground tabular-nums">
          {count}
        </span>
      </h2>
      {children}
    </section>
  )
}

function OpenItems({
  scope,
  items,
  onOpen,
}: { scope: Scope; items: readonly BacklogItemSummary[] } & Opening) {
  const move = useMoveBacklogItem(scope)
  const handleDragEnd = (event: DragEndEvent) => {
    const { source } = event.operation
    if (event.canceled || !isSortable(source)) return
    const numbers = items.map((item) => item.number)
    const moved = backlogMoveOf({ numbers, number: Number(source.id), to: source.index })
    if (moved === undefined) return
    move.mutate(moved, { onError: (failure) => toast.error(messageOf(failure)) })
  }
  return (
    <DragDropProvider onDragEnd={handleDragEnd}>
      <ol className={LIST_CLASS}>
        {items.map((item, index) => (
          <SortableBacklogRow key={item.number} item={item} index={index} onOpen={onOpen} />
        ))}
      </ol>
    </DragDropProvider>
  )
}

function ClosedItems({ scope, onOpen }: { scope: Scope } & Opening) {
  const query = useClosedBacklog(scope)
  return (
    <QueryGate query={query} label="the closed items" skeleton={<ListSkeleton />}>
      {({ items }) =>
        items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing is shipped or dropped yet.</p>
        ) : (
          <ul className={LIST_CLASS}>
            {items.map((item) => (
              <BacklogRow key={item.number} item={item} onOpen={onOpen} />
            ))}
          </ul>
        )
      }
    </QueryGate>
  )
}

function Closed(props: { scope: Scope } & Opening) {
  const [open, setOpen] = useState(false)
  const handleToggle = () => setOpen((current) => !current)
  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        className="flex w-fit items-center gap-1 rounded-sm text-sm text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronRight
          className={cn('size-3.5 transition-transform', open && 'rotate-90')}
          aria-hidden
        />
        Shipped and dropped
      </button>
      {open ? <ClosedItems {...props} /> : null}
    </section>
  )
}

function NothingOpen({
  filtered,
  onAdd,
  onClearFilter,
}: {
  filtered: boolean
  onAdd: () => void
  onClearFilter?: (() => void) | undefined
}) {
  if (filtered && onClearFilter !== undefined) {
    return (
      <Empty variant="outline">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FilterX />
          </EmptyMedia>
          <EmptyTitle>No open items with this filter</EmptyTitle>
          <EmptyDescription>Other routines of this project can have open items.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm" variant="outline" onClick={onClearFilter}>
            Show all items
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <Empty variant="outline">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ListTodo />
        </EmptyMedia>
        <EmptyTitle>Nothing open in the backlog</EmptyTitle>
        <EmptyDescription>
          You and your agents share this list. Agents add what they find, take items to work on, and
          ask you here when they need a decision.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm" onClick={onAdd}>
          <Plus data-icon="inline-start" />
          Add item
        </Button>
      </EmptyContent>
    </Empty>
  )
}

export function BacklogList({
  projectId,
  routineId,
  onOpen,
  onAdd,
  onClearFilter,
}: Scope & Opening & { onAdd: () => void; onClearFilter?: (() => void) | undefined }) {
  const scope = { projectId, routineId }
  const query = useOpenBacklog(scope)
  const renderOpen = ({ items, total }: BacklogListOutput) => {
    if (items.length === 0) {
      return (
        <NothingOpen
          filtered={routineId !== undefined}
          onAdd={onAdd}
          onClearFilter={onClearFilter}
        />
      )
    }
    const groups = new Map(backlogGroupsOf(items).map(({ group, items: held }) => [group, held]))
    const decisions = groups.get(EBacklogGroup.Decisions) ?? []
    const open = groups.get(EBacklogGroup.Open) ?? []
    return (
      <>
        {decisions.length === 0 ? null : (
          <Group title="Needs your decision" count={decisions.length}>
            <div className="flex flex-col gap-3">
              {decisions.map((item) => (
                <BacklogDecision
                  key={`${item.number}:${item.decision?.askedAt}`}
                  item={item}
                  onOpenItem={() => onOpen(item.number)}
                />
              ))}
            </div>
          </Group>
        )}
        {open.length === 0 ? null : (
          <Group title="Open" count={open.length}>
            <OpenItems scope={scope} items={open} onOpen={onOpen} />
          </Group>
        )}
        {total > items.length ? (
          <p className="text-xs text-muted-foreground">
            The first {items.length} of {total} open items.
          </p>
        ) : null}
      </>
    )
  }
  return (
    <div className="flex flex-col gap-6">
      <QueryGate query={query} label="the backlog" skeleton={<ListSkeleton />}>
        {renderOpen}
      </QueryGate>
      <Closed scope={scope} onOpen={onOpen} />
    </div>
  )
}
