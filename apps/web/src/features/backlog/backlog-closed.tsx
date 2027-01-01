'use client'

import { ChevronRight } from 'lucide-react'
import { useState } from 'react'

import { cn } from '@dltech/atlas-ui/lib/utils'

import { QueryGate } from '@/features/settings/data/shared/query-gate'

import {
  BACKLOG_LIST_CLASS,
  BacklogCutNote,
  type BacklogListScope,
  BacklogListSkeleton,
} from './backlog-list-parts'
import { BacklogRow } from './backlog-row'
import { useClosedBacklog } from './data/backlog-api'

type ClosedProps = { scope: BacklogListScope; onOpen: (number: number) => void }

function ClosedItems({ scope, onOpen }: ClosedProps) {
  const query = useClosedBacklog(scope)
  return (
    <QueryGate query={query} label="the closed items" skeleton={<BacklogListSkeleton />}>
      {(list) =>
        list.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {scope.search === ''
              ? 'Nothing is shipped or dropped yet.'
              : `No shipped or dropped items match “${scope.search}”.`}
          </p>
        ) : (
          <>
            <ul className={BACKLOG_LIST_CLASS}>
              {list.items.map((item) => (
                <BacklogRow key={item.number} item={item} onOpen={onOpen} />
              ))}
            </ul>
            <BacklogCutNote list={list} />
          </>
        )
      }
    </QueryGate>
  )
}

export function BacklogClosed(props: ClosedProps) {
  const [opened, setOpened] = useState(false)
  const open = opened || props.scope.search !== ''
  const handleToggle = () => setOpened(!open)
  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleToggle}
        disabled={props.scope.search !== ''}
        aria-expanded={open}
        className="flex w-fit items-center gap-1 rounded-sm text-sm text-muted-foreground outline-hidden enabled:hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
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
