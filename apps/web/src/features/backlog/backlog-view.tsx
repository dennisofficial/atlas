'use client'

import { ArrowLeftIcon, Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'

import { ALL_ROUTINES, NO_ROUTINE, routineFilterOf } from '@dltech/atlas-client/backlog'
import { Button } from '@dltech/atlas-ui/components/button'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'

import { fetchProjects } from '@/features/projects/data/projects-api'
import { useRoutines } from '@/features/routines/data/routines-api'
import { PROJECTS_KEY } from '@/lib/cloud-keys'
import { useRouteParam } from '@/lib/route-param'
import { useCloudQuery } from '@/lib/use-cloud-query'

import {
  BACKLOG_ITEM_PARAM,
  BACKLOG_ROUTINE_PARAM,
  backlogHrefOf,
  backlogNumberOf,
} from './backlog-href'
import { BacklogAddSheet, BacklogItemSheet } from './backlog-item-sheet'
import { BacklogList } from './backlog-list'

export function BacklogView() {
  const router = useRouter()
  const params = useSearchParams()
  const projectId = useRouteParam('projectId')
  const project = useCloudQuery({ key: PROJECTS_KEY, load: fetchProjects }).data?.find(
    (entry) => entry.id === projectId,
  )
  const routines = (useRoutines().data ?? []).filter((routine) => routine.projectId === projectId)
  const [adding, setAdding] = useState(false)
  const routine = params.get(BACKLOG_ROUTINE_PARAM)
  const routineId = routineFilterOf(routine ?? ALL_ROUTINES)
  const number = backlogNumberOf(params.get(BACKLOG_ITEM_PARAM))

  const show = (next: { number?: number | null; routine?: string | null }) =>
    router.replace(backlogHrefOf({ projectId, number, routine, ...next }), { scroll: false })
  const handleOpen = (opened: number) => show({ number: opened })
  const handleClose = () => show({ number: null })
  const handleRoutine = (event: React.ChangeEvent<HTMLSelectElement>) =>
    show({ routine: event.target.value === ALL_ROUTINES ? null : event.target.value })
  const handleClearFilter = () => show({ routine: null })
  const handleAdd = () => setAdding(true)
  const handleAddClosed = () => setAdding(false)

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-7 sm:py-12">
        <header className="flex flex-col gap-3">
          <Link
            href="/projects"
            className="flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" aria-hidden />
            All projects
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="min-w-0 truncate text-xl font-medium tracking-tight">
              {project?.name ?? 'Project'}
              <span className="ml-2 text-sm font-normal text-muted-foreground">Backlog</span>
            </h1>
            <div className="flex items-center gap-2">
              {routines.length === 0 && routine === null ? null : (
                <NativeSelect
                  size="sm"
                  aria-label="Filter by routine"
                  value={routine ?? ALL_ROUTINES}
                  onChange={handleRoutine}
                  className="max-w-48"
                >
                  <NativeSelectOption value={ALL_ROUTINES}>All routines</NativeSelectOption>
                  <NativeSelectOption value={NO_ROUTINE}>No routine</NativeSelectOption>
                  {routines.map((entry) => (
                    <NativeSelectOption key={entry.routineId} value={entry.routineId}>
                      {entry.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              )}
              <Button size="sm" onClick={handleAdd}>
                <Plus data-icon="inline-start" />
                Add item
              </Button>
            </div>
          </div>
        </header>
        <BacklogList
          key={projectId}
          projectId={projectId}
          routineId={routineId}
          onOpen={handleOpen}
          onAdd={handleAdd}
          onClearFilter={handleClearFilter}
        />
      </div>
      <BacklogItemSheet projectId={projectId} number={number} onClose={handleClose} />
      <BacklogAddSheet
        projectId={projectId}
        routineId={routineId}
        open={adding}
        onClose={handleAddClosed}
      />
    </div>
  )
}
