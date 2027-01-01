'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { z } from 'zod'

import { routineEditOf, routineSaveOf, type RoutineField } from '@dltech/atlas-client/routines'
import { isRoutineFinished, type Routine } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import { Field, FieldDescription, FieldLabel } from '@dltech/atlas-ui/components/field'
import { Input } from '@dltech/atlas-ui/components/input'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@dltech/atlas-ui/components/sheet'
import { Switch } from '@dltech/atlas-ui/components/switch'

import {
  ROUTINE_TIMEZONE_KEY,
  routineTimezoneOf,
} from '@/features/settings/data/personal/routine-settings'
import { effortOfName } from '@/features/threads/data/model-selection'
import { useModelPicker } from '@/features/threads/data/use-model-picker'
import { fetchProjects } from '@/features/projects/data/projects-api'
import { messageOf } from '@/features/threads/data/message-of'
import { ModelPickerControls } from '@/features/threads/model-picker'
import { useCloudSettings } from '@/lib/cloud-settings'
import { PROJECTS_KEY } from '@/lib/cloud-keys'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'

import { useCreateRoutine, useRemoveRoutine, useUpdateRoutine } from './data/routines-api'
import { ConflictNote } from './parts/conflict-note'
import { RoutinePublisherField } from './routine-publisher-field'
import { RoutineScheduleField } from './routine-schedule-field'
import { useRoutineDraft } from './use-routine-draft'

const LABEL = 'flex flex-col gap-1.5 text-sm font-medium'
const CONTROL =
  'w-full rounded-md border border-input bg-transparent px-2.5 py-1.5 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring'

function RoutineForm({
  routine,
  defaultProjectId,
  onDone,
}: {
  routine: Routine | undefined
  defaultProjectId: string
  onDone: () => void
}) {
  const router = useRouter()
  const projects = useCloudQuery({ key: PROJECTS_KEY, load: fetchProjects })
  const models = useModelPicker()
  const settings = useCloudSettings()
  const create = useCreateRoutine()
  const update = useUpdateRoutine()
  const remove = useRemoveRoutine()
  const storedTimezone = settings.read({ key: ROUTINE_TIMEZONE_KEY, schema: z.string() })
  const { draft, conflicts, patch } = useRoutineDraft({
    routine,
    projectId: defaultProjectId,
    defaultTimezone: routineTimezoneOf(storedTimezone),
  })
  const [failure, setFailure] = useState<string | null>(null)
  const saving = create.isPending || update.isPending || remove.isPending

  const projectOptions = projects.state === EQueryState.Ready ? projects.data : []
  const projectId = draft.projectId === '' ? (projectOptions[0]?.id ?? '') : draft.projectId
  const noteOf = (...fields: RoutineField[]) =>
    !saving && fields.some((field) => conflicts.has(field)) ? <ConflictNote /> : null

  const createRoutine = async () => {
    const save = routineSaveOf(draft)
    if (!save.ok) {
      setFailure(save.reason)
      return
    }
    const created = await create.mutateAsync({ ...save.body, projectId })
    onDone()
    router.push(`/routines/${encodeURIComponent(created.routineId)}`)
  }

  const saveEdit = async (current: Routine) => {
    const edit = routineEditOf({ routine: current, draft })
    if (!edit.ok) {
      setFailure(edit.reason)
      return
    }
    if (edit.update !== null) await update.mutateAsync(edit.update)
    onDone()
  }

  const submit = async () => {
    setFailure(null)
    try {
      await (routine === undefined ? createRoutine() : saveEdit(routine))
    } catch (error) {
      setFailure(messageOf(error))
    }
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void submit()
  }

  const handleDelete = () => {
    if (routine === undefined) return
    setFailure(null)
    remove
      .mutateAsync(routine.routineId)
      .then(() => {
        onDone()
        router.push('/routines')
      })
      .catch((error: unknown) => setFailure(messageOf(error)))
  }

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit}>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <Field>
          <FieldLabel htmlFor="routine-name">Name</FieldLabel>
          <Input
            id="routine-name"
            value={draft.name}
            onChange={(event) => patch({ name: event.target.value })}
            required
            maxLength={120}
          />
          {noteOf('name')}
        </Field>

        <Field>
          <FieldLabel htmlFor="routine-project">Project</FieldLabel>
          <NativeSelect
            id="routine-project"
            className="w-full"
            value={projectId}
            onChange={(event) => patch({ projectId: event.target.value })}
            disabled={routine !== undefined}
          >
            {projectOptions.map((project) => (
              <NativeSelectOption key={project.id} value={project.id}>
                {project.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>

        <h2 className="text-xs font-medium text-muted-foreground">Schedule</h2>
        {routine === undefined || isRoutineFinished(routine) ? null : (
          <Field orientation="horizontal">
            <Switch
              id="routine-enabled"
              aria-label="Run on schedule"
              checked={draft.enabled}
              onCheckedChange={(enabled) => patch({ enabled })}
            />
            <div className="flex flex-col gap-0.5">
              <FieldLabel htmlFor="routine-enabled">Run on schedule</FieldLabel>
              <FieldDescription>
                Off pauses the routine. The prompt, KPIs and backlog are kept.
              </FieldDescription>
              {noteOf('enabled')}
            </div>
          </Field>
        )}
        <RoutineScheduleField
          when={draft.when}
          timezone={draft.timezone}
          once={draft.once}
          onWhenChange={(when) => patch({ when })}
          onTimezoneChange={(timezone) => patch({ timezone })}
          onOnceChange={(once) => patch({ once })}
        />
        {noteOf('when', 'timezone', 'once')}

        <Field>
          <FieldLabel>Model</FieldLabel>
          <ModelPickerControls
            picker={models}
            selection={{ ...draft.model, effort: effortOfName(draft.model.effort || undefined) }}
            onSelectionChange={(selection) => patch({ model: selection })}
          />
          <FieldDescription>
            Account default follows your model setting at the moment each run starts.
          </FieldDescription>
          {noteOf('model')}
        </Field>

        <RoutinePublisherField
          value={draft.publisher}
          onChange={(publisher) => patch({ publisher })}
        />
        {noteOf('publisher')}

        <label className={LABEL} htmlFor="routine-prompt">
          Prompt
          <textarea
            id="routine-prompt"
            value={draft.prompt}
            onChange={(event) => patch({ prompt: event.target.value })}
            rows={7}
            required
            maxLength={20_000}
            className={CONTROL}
          />
        </label>
        {noteOf('prompt')}
        <Field>
          <FieldDescription>
            The prompt is sent as the session&rsquo;s first message, unchanged. You and the agent
            both edit routines, and either side&rsquo;s changes show up here.
          </FieldDescription>
        </Field>

        {failure === null ? null : (
          <p role="alert" className="text-xs text-destructive">
            {failure}
          </p>
        )}
      </div>

      <SheetFooter className="flex-row justify-end">
        {routine === undefined ? null : (
          <Button
            type="button"
            variant="ghost"
            className="mr-auto text-destructive"
            onClick={handleDelete}
            disabled={saving}
          >
            Delete
          </Button>
        )}
        <SheetClose render={<Button type="button" variant="ghost" />}>Cancel</SheetClose>
        <Button type="submit" disabled={saving}>
          {routine === undefined ? 'Create routine' : 'Save routine'}
        </Button>
      </SheetFooter>
    </form>
  )
}

export function RoutineCreateSheet({
  open,
  onOpenChange,
  routine,
  defaultProjectId = '',
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  routine?: Routine
  defaultProjectId?: string
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{routine === undefined ? 'New routine' : 'Edit routine'}</SheetTitle>
          <SheetDescription>
            A saved prompt on a schedule. Each run is a fresh session, on this project.
          </SheetDescription>
        </SheetHeader>
        <RoutineForm
          key={`${routine?.routineId ?? 'new'}:${open ? 'open' : 'closed'}`}
          routine={routine}
          defaultProjectId={defaultProjectId}
          onDone={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  )
}
