'use client'

import { DragDropProvider, type DragEndEvent } from '@dnd-kit/react'
import { isSortable } from '@dnd-kit/react/sortable'
import { SearchIcon } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { toast } from 'sonner'

import { backlogGroupsOf, backlogMoveOf, EBacklogGroup } from '@dltech/atlas-client/backlog'
import type { BacklogItemSummary, BacklogListOutput } from '@dltech/atlas-protocol'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'

import { QueryGate } from '@/features/settings/data/shared/query-gate'
import { messageOf } from '@/features/threads/data/message-of'

import { BacklogClosed } from './backlog-closed'
import { BacklogDecision } from './backlog-decision'
import { NoOpenItems } from './backlog-empty'
import {
  BACKLOG_LIST_CLASS,
  BacklogCutNote,
  type BacklogListScope,
  BacklogListSkeleton,
} from './backlog-list-parts'
import { SortableBacklogRow } from './backlog-row'
import { useMoveBacklogItem, useOpenBacklog } from './data/backlog-api'

const SEARCH_DEBOUNCE_MS = 200
const SEARCH_MAX = 400

type Opening = { onOpen: (number: number) => void }

const handleMoveFailure = (failure: unknown) => toast.error(messageOf(failure))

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
}: { scope: BacklogListScope; items: readonly BacklogItemSummary[] } & Opening) {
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
      <ol className={BACKLOG_LIST_CLASS}>
        {items.map((item, index) => (
          <SortableBacklogRow key={item.number} item={item} index={index} onOpen={onOpen} />
        ))}
      </ol>
    </DragDropProvider>
  )
}

function OpenGroups({
  scope,
  list,
  onOpen,
}: { scope: BacklogListScope; list: BacklogListOutput } & Opening) {
  const groups = new Map(backlogGroupsOf(list.items).map(({ group, items }) => [group, items]))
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
      <BacklogCutNote list={list} />
    </>
  )
}

export function BacklogList({
  projectId,
  routineId,
  onOpen,
  onAdd,
  onClearFilter,
}: {
  projectId: string
  routineId: string | null | undefined
  onAdd: () => void
  onClearFilter?: (() => void) | undefined
} & Opening) {
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const scope = { projectId, routineId, search }
  const query = useOpenBacklog(scope)

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [typed])

  const handleClearSearch = () => {
    setTyped('')
    setSearch('')
  }

  return (
    <div className="flex flex-col gap-6">
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          type="search"
          aria-label="Search the backlog"
          placeholder="Search open, shipped and dropped items"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          maxLength={SEARCH_MAX}
        />
      </InputGroup>
      <QueryGate query={query} label="the backlog" skeleton={<BacklogListSkeleton />}>
        {(list) =>
          list.items.length === 0 ? (
            <NoOpenItems
              search={search}
              filtered={routineId !== undefined}
              onAdd={onAdd}
              onClearSearch={handleClearSearch}
              onClearFilter={onClearFilter}
            />
          ) : (
            <OpenGroups scope={scope} list={list} onOpen={onOpen} />
          )
        }
      </QueryGate>
      <BacklogClosed scope={scope} onOpen={onOpen} />
    </div>
  )
}
