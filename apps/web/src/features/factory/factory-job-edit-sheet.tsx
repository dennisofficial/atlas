'use client'

import { useId, useState } from 'react'
import { toast } from 'sonner'

import {
  factoryJobBlockerOf,
  factoryJobFormOf,
  type FactoryJobDraft,
  type FactoryJobHeld,
  factoryJobRemoveConfirmOf,
  factoryJobUpdateOf,
  heldFactoryJobEditOf,
} from '@dltech/atlas-client/factory'
import { timezoneCityOf } from '@dltech/atlas-client/routines'
import { DATA_SOURCE_NAMES, type EDataSource, EJobKind } from '@dltech/atlas-core'
import type { FactoryJob } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import { Field, FieldLabel } from '@dltech/atlas-ui/components/field'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@dltech/atlas-ui/components/sheet'
import { Switch } from '@dltech/atlas-ui/components/switch'
import { Textarea } from '@dltech/atlas-ui/components/textarea'

import { LibraryConfirmDialog } from '@/features/settings/parts/library-confirm-dialog'
import { messageOf } from '@/features/threads/data/message-of'

import { useRemoveFactoryJob, useUpdateFactoryJob } from './data/factory-api'
import { ConflictNote } from '@/features/routines/parts/conflict-note'
import { FactoryJobPrompt } from './factory-job-prompt'
import { FactoryScheduleFields } from './factory-schedule-fields'

function EditForm({
  job,
  missing,
  onDone,
  onRemoved,
}: {
  job: FactoryJob
  missing: EDataSource | null
  onDone: () => void
  onRemoved: () => void
}) {
  const { routineId, name, timezone, jobKind } = job.routine
  const custom = jobKind === EJobKind.Custom
  const enabledId = useId()
  const instructionsId = useId()
  const [held, setHeld] = useState<FactoryJobHeld | null>(null)
  const [removing, setRemoving] = useState(false)
  const update = useUpdateFactoryJob()
  const remove = useRemoveFactoryJob()
  const confirm = factoryJobRemoveConfirmOf(name)
  const busy = update.isPending || remove.isPending
  const failure = update.error ?? remove.error
  const { draft: form, conflicts } = factoryJobFormOf({ job, held })
  const savedEnabled = job.routine.enabled
  const locked = missing !== null && !form.enabled && !savedEnabled
  const blocker = factoryJobBlockerOf({
    draft: form,
    kind: jobKind ?? EJobKind.Custom,
    missing,
    savedEnabled,
  })

  const handleChange = (patch: Partial<FactoryJobDraft>) =>
    setHeld((current) => heldFactoryJobEditOf({ job, held: current, patch }))

  const noteOf = (field: keyof FactoryJobDraft) =>
    !busy && conflicts.has(field) ? <ConflictNote /> : null

  const handleSave = () => {
    const changes = factoryJobUpdateOf({ job, draft: form })
    if (changes === null) return onDone()
    update
      .mutateAsync(changes)
      .then(() => {
        toast.success('Job saved.')
        onDone()
      })
      .catch(() => {})
  }

  const handleRemove = () => {
    remove
      .mutateAsync(routineId)
      .then(() => {
        toast.success(`${name} removed.`)
        onRemoved()
      })
      .catch(() => {})
  }

  return (
    <form
      className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-4 text-sm"
      onSubmit={(event) => {
        event.preventDefault()
        handleSave()
      }}
    >
      <Field orientation="horizontal" className="min-h-11 justify-between">
        <FieldLabel htmlFor={enabledId}>Run on schedule</FieldLabel>
        <Switch
          id={enabledId}
          aria-label="Run on schedule"
          disabled={locked}
          checked={form.enabled}
          onCheckedChange={(enabled) => handleChange({ enabled })}
        />
      </Field>
      {noteOf('enabled')}
      {missing === null ? null : (
        <p className="text-foreground/70">Needs {DATA_SOURCE_NAMES[missing]}</p>
      )}
      <div className="flex flex-col gap-2">
        <p className="font-medium">Schedule · {timezoneCityOf(timezone)}</p>
        <FactoryScheduleFields
          name={name}
          cron={form.cron}
          onCronChange={(cron) => handleChange({ cron })}
        />
        {noteOf('cron')}
      </div>
      <Field>
        <FieldLabel htmlFor={instructionsId}>Instructions</FieldLabel>
        <Textarea
          id={instructionsId}
          required={custom}
          maxLength={20_000}
          value={form.instructions}
          placeholder={
            custom ? 'What should Atlas check on each run?' : 'Anything extra (optional)'
          }
          onChange={(event) => handleChange({ instructions: event.target.value })}
        />
        {noteOf('instructions')}
      </Field>
      <FactoryJobPrompt routineId={routineId} />
      {failure === null ? null : (
        <p role="alert" className="text-warning wrap-anywhere">
          {messageOf(failure)}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <Button
          type="button"
          variant="ghost"
          className="text-destructive max-md:min-h-11"
          disabled={busy}
          onClick={() => setRemoving(true)}
        >
          Remove job
        </Button>
        <Button type="submit" className="max-md:min-h-11" disabled={busy || blocker !== null}>
          Save changes
        </Button>
      </div>
      <LibraryConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={confirm.title}
        description={confirm.description}
        confirmLabel={confirm.confirmLabel}
        onConfirm={handleRemove}
      />
    </form>
  )
}

export function FactoryJobEditSheet({
  open,
  onClose,
  ...form
}: {
  open: boolean
  onClose: () => void
  job: FactoryJob
  missing: EDataSource | null
  onRemoved: () => void
}) {
  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Edit {form.job.routine.name}</SheetTitle>
          <SheetDescription>Changes apply from the next run.</SheetDescription>
        </SheetHeader>
        {open ? <EditForm {...form} onDone={onClose} /> : null}
      </SheetContent>
    </Sheet>
  )
}
