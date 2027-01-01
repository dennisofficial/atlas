'use client'

import { useState } from 'react'

import { EBacklogState } from '@dltech/atlas-core'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@dltech/atlas-ui/components/sheet'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'

import { QueryGate } from '@/features/settings/data/shared/query-gate'

import { BacklogDecision } from './backlog-decision'
import { BacklogItemActions } from './backlog-item-actions'
import { BacklogItemBody } from './backlog-item-body'
import { BacklogItemForm } from './backlog-item-form'
import { BacklogStateWord } from './backlog-state'
import { useBacklogItem } from './data/backlog-api'

const SHEET_CLASS = 'data-[side=right]:w-full data-[side=right]:sm:max-w-lg'

function ItemSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-24 w-full" />
    </div>
  )
}

function BacklogItem({ projectId, number }: { projectId: string; number: number }) {
  const query = useBacklogItem({ projectId, number })
  const [editing, setEditing] = useState(false)
  const handleEdit = () => setEditing(true)
  const handleEdited = () => setEditing(false)
  const shown = query.data?.item
  return (
    <>
      <SheetHeader>
        <SheetDescription>
          <span className="mr-2 font-mono text-xs tabular-nums">#{number}</span>
          {shown === undefined ? null : <BacklogStateWord state={shown.state} className="mr-2" />}
          {shown?.routineName ? (
            <span className="text-xs wrap-break-word">{shown.routineName}</span>
          ) : null}
        </SheetDescription>
        <SheetTitle className="text-pretty wrap-break-word">
          {shown?.title ?? `Backlog item #${number}`}
        </SheetTitle>
      </SheetHeader>
      <QueryGate query={query} label={`item #${number}`} skeleton={<ItemSkeleton />}>
        {({ item, entries }) =>
          editing ? (
            <BacklogItemForm projectId={projectId} item={item} onDone={handleEdited} />
          ) : (
            <div className="-mx-4 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4">
              <BacklogItemActions item={item} onEdit={handleEdit} />
              {item.state === EBacklogState.NeedsDecision ? (
                <BacklogDecision key={item.decision?.askedAt} item={item} />
              ) : null}
              <BacklogItemBody item={item} entries={entries} />
            </div>
          )
        }
      </QueryGate>
    </>
  )
}

export function BacklogItemSheet({
  projectId,
  number,
  onClose,
}: {
  projectId: string
  number: number | null
  onClose: () => void
}) {
  const handleOpenChange = (open: boolean) => {
    if (!open) onClose()
  }
  return (
    <Sheet open={number !== null} onOpenChange={handleOpenChange}>
      <SheetContent side="right" className={SHEET_CLASS}>
        {number === null ? null : (
          <BacklogItem key={number} projectId={projectId} number={number} />
        )}
      </SheetContent>
    </Sheet>
  )
}

export function BacklogAddSheet({
  projectId,
  routineId,
  open,
  onClose,
}: {
  projectId: string
  routineId: string | null | undefined
  open: boolean
  onClose: () => void
}) {
  const handleOpenChange = (next: boolean) => {
    if (!next) onClose()
  }
  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent side="right" className={SHEET_CLASS}>
        <SheetHeader>
          <SheetTitle>New backlog item</SheetTitle>
          <SheetDescription>Agents of this project can find it and take it.</SheetDescription>
        </SheetHeader>
        <BacklogItemForm projectId={projectId} routineId={routineId} onDone={onClose} />
      </SheetContent>
    </Sheet>
  )
}
