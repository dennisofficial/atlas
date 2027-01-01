'use client'

import { ListOrdered, Plus } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { backlogGroupsOf, EBacklogGroup } from '@dltech/atlas-client/backlog'
import type { BacklogListOutput } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'

import { QueryGate } from '@/features/settings/data/shared/query-gate'

import { BacklogListSkeleton } from './backlog-list-parts'
import { BacklogOpenItems } from './backlog-open-items'
import { BacklogRankedRow } from './backlog-ranked-row'
import { backlogHrefOf } from './backlog-href'
import { useOpenBacklog } from './data/backlog-api'

const openItemsOf = (list: BacklogListOutput) =>
  backlogGroupsOf(list.items).find(({ group }) => group === EBacklogGroup.Open)?.items ?? []

const waitingCountOf = (list: BacklogListOutput): number =>
  list.items.length - openItemsOf(list).length

function RankedEmpty({
  jobName,
  add,
  onShowAll,
}: {
  jobName: string | undefined
  add: ReactNode
  onShowAll: (() => void) | undefined
}) {
  const filtered = jobName !== undefined && onShowAll !== undefined
  return (
    <Empty variant="outline">
      <EmptyHeader>
        <EmptyMedia>
          <ListOrdered aria-hidden className="size-5 text-foreground/70" />
        </EmptyMedia>
        <EmptyTitle>{filtered ? `No ${jobName} items` : 'Nothing queued'}</EmptyTitle>
        <EmptyDescription>
          {filtered
            ? 'Other jobs may have work waiting.'
            : 'Atlas will add findings here. You can add one too.'}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {filtered ? (
          <Button variant="outline" onClick={onShowAll}>
            Show all jobs
          </Button>
        ) : (
          add
        )}
      </EmptyContent>
    </Empty>
  )
}

export function BacklogRankedList({
  projectId,
  routineId,
  jobName,
  showJob,
  filter,
  onOpen,
  onAdd,
  onShowAll,
}: {
  projectId: string
  routineId: string | null | undefined
  jobName?: string | undefined
  showJob: boolean
  filter?: ReactNode
  onOpen: (number: number) => void
  onAdd: () => void
  onShowAll?: (() => void) | undefined
}) {
  const scope = { projectId, routineId, search: '' }
  const query = useOpenBacklog(scope)
  const list = query.data
  const count = list === undefined ? 0 : list.total - waitingCountOf(list)
  const add = (
    <Button size="sm" variant="outline" className="max-md:min-h-11" onClick={onAdd}>
      <Plus data-icon="inline-start" />
      Add item
    </Button>
  )

  return (
    <section aria-label="Backlog" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">
          Backlog
          {count > 0 ? <span className="ms-2 text-foreground/70">{count}</span> : null}
        </h2>
        <div className="flex max-w-full flex-wrap gap-2">
          {filter}
          {count > 0 ? add : null}
        </div>
      </div>
      <QueryGate query={query} label="the backlog" skeleton={<BacklogListSkeleton />}>
        {(ready) => {
          const items = openItemsOf(ready)
          if (items.length === 0) {
            return <RankedEmpty jobName={jobName} add={add} onShowAll={onShowAll} />
          }
          return (
            <>
              <BacklogOpenItems scope={scope} items={items} className="divide-y divide-border/80">
                {(item, index) => (
                  <BacklogRankedRow
                    key={item.number}
                    item={item}
                    index={index}
                    showJob={showJob}
                    onOpen={onOpen}
                  />
                )}
              </BacklogOpenItems>
              {ready.total > ready.items.length ? (
                <p className="text-xs text-muted-foreground">
                  These are the first {ready.items.length} of {ready.total} items.
                </p>
              ) : null}
            </>
          )
        }}
      </QueryGate>
      <Link
        href={backlogHrefOf({ projectId, routine: routineId })}
        className="w-fit rounded-sm text-xs text-muted-foreground outline-hidden hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        Search and closed items
      </Link>
    </section>
  )
}
