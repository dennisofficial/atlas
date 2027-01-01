'use client'

import { Play } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

import {
  dateAt,
  pushedSessionStateOf,
  ROUTINE_PUBLISHER_LABEL,
  ROUTINE_RECENT_RUN_LIMIT,
  relativeOf,
  routineCurrentRunOf,
  routineModelLineOf,
  routinePublisherLabelOf,
  routineScheduleLineOf,
  routineStateOf,
} from '@dltech/atlas-client/routines'
import { isRoutineFinished, type Routine } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'

import { RoutineBacklog } from '@/features/backlog/routine-backlog'
import { fetchProjects } from '@/features/projects/data/projects-api'
import { useClock } from '@/features/shell/use-clock'
import { useSessions } from '@/features/shell/use-sessions'
import { useModelPicker } from '@/features/threads/data/use-model-picker'
import { messageOf } from '@/features/threads/data/message-of'
import { PROJECTS_KEY } from '@/lib/cloud-keys'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'

import { useRoutineRuns, useRunRoutineNow, useUpdateRoutine } from './data/routines-api'
import { RoutineCreateSheet } from './routine-create-sheet'
import { RoutineKpis } from './routine-kpis'
import { RoutineRunList } from './routine-run-list'
import { RoutineStatusWord } from './routine-status'

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

export function RoutineDetail({ routine }: { routine: Routine }) {
  const router = useRouter()
  const now = useClock()
  const timeZone = routine.timezone
  const sessions = useSessions()
  const sessionState = pushedSessionStateOf({ sessionId: routine.lastSessionId, sessions })
  const runs = useRoutineRuns(routine.routineId)
  const update = useUpdateRoutine()
  const runNow = useRunRoutineNow()
  const models = useModelPicker()
  const projects = useCloudQuery({ key: PROJECTS_KEY, load: fetchProjects })
  const projectName =
    projects.data?.find((project) => project.id === routine.projectId)?.name ??
    (projects.state === EQueryState.Loading ? '' : routine.projectId)
  const [editOpen, setEditOpen] = useState(false)
  const modelLine = routineModelLineOf({ routine, models: models.options.models })
  const state = routineStateOf({ routine, sessionState })
  const finished = isRoutineFinished(routine)
  const currentRun = routineCurrentRunOf({ routine, sessionState, now, timeZone })

  const handleEditOpenChange = (open: boolean) => setEditOpen(open)

  const handleToggleEnabled = () => {
    update
      .mutateAsync({ routineId: routine.routineId, enabled: !routine.enabled })
      .catch((failure: unknown) => toast.error(messageOf(failure)))
  }

  const handleRunNow = () => {
    runNow
      .mutateAsync(routine.routineId)
      .then((result) => router.push(`/sessions/${encodeURIComponent(result.sessionId)}`))
      .catch((failure: unknown) => toast.error(messageOf(failure)))
  }

  return (
    <>
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate text-sm font-medium">{routine.name}</h1>
          <RoutineStatusWord state={state} />
          <span className="truncate text-xs text-muted-foreground">{projectName}</span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
            Edit
          </Button>
          {finished ? null : (
            <Button variant="outline" size="sm" onClick={handleToggleEnabled}>
              {routine.enabled ? 'Pause' : 'Resume'}
            </Button>
          )}
          <Button size="sm" onClick={handleRunNow} disabled={runNow.isPending}>
            <Play data-icon="inline-start" />
            Run now
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-2xl flex-col gap-6 px-6 py-5">
          <p className="text-xs text-muted-foreground">
            {finished
              ? 'This one-time routine is finished. Edit its schedule to run it again.'
              : 'Run now starts immediately, off schedule, and leaves the next run where it is.'}
          </p>

          <dl className="grid grid-cols-2 gap-4">
            <Fact label="Schedule">
              {routineScheduleLineOf({ routine, timeZone })}
              <span className="ml-1.5 text-xs text-muted-foreground">{timeZone}</span>
            </Fact>
            <Fact label="Next run">
              {finished ? (
                'None'
              ) : (
                <>
                  <span className="font-mono tabular-nums">
                    {dateAt({ iso: routine.nextRunAt, timeZone })}
                  </span>
                  <span className="ml-1.5 text-xs text-muted-foreground">
                    {relativeOf({ from: now, to: routine.nextRunAt })}
                  </span>
                </>
              )}
            </Fact>
            <Fact label="Project">{projectName}</Fact>
            <Fact label={ROUTINE_PUBLISHER_LABEL}>
              {routinePublisherLabelOf(routine.publisher)}
            </Fact>
            <Fact label="Model">
              {modelLine.label}
              {modelLine.details.map((detail) => (
                <span key={detail} className="ml-1.5 text-xs text-muted-foreground">
                  {detail}
                </span>
              ))}
            </Fact>
          </dl>

          {currentRun === null ? null : (
            <section className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm">Current run</span>
                <span className="text-xs text-muted-foreground">{currentRun.startedLine}</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link href={`/sessions/${encodeURIComponent(currentRun.sessionId)}`} />}
              >
                Open session
              </Button>
            </section>
          )}

          <RoutineKpis routine={routine} />

          <section className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xs text-muted-foreground">Prompt</h2>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Edit
              </button>
            </div>
            <p className="whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-3 text-sm leading-relaxed">
              {routine.prompt}
            </p>
          </section>

          <RoutineBacklog projectId={routine.projectId} routineId={routine.routineId} />

          <section className="flex flex-col gap-1">
            <h2 className="text-xs text-muted-foreground">Recent runs</h2>
            {runs.state === EQueryState.Failed ? (
              <p className="py-2 text-xs text-destructive">{runs.error.message}</p>
            ) : (
              <RoutineRunList
                runs={runs.data ?? []}
                timeZone={timeZone}
                limit={ROUTINE_RECENT_RUN_LIMIT}
              />
            )}
          </section>
        </div>
      </div>

      <RoutineCreateSheet open={editOpen} onOpenChange={handleEditOpenChange} routine={routine} />
    </>
  )
}
