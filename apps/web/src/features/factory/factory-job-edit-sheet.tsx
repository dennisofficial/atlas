'use client'

import { useId, useState } from 'react'
import { toast } from 'sonner'

import {
  factoryJobBlockerOf,
  factoryJobDraftOf,
  factoryJobRemoveConfirmOf,
  factoryJobUpdateOf,
  timezoneCityOf,
} from '@dltech/atlas-client/factory'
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
  const [saved] = useState(() => job)
  const [form, setForm] = useState(() => factoryJobDraftOf(job))
  const [removing, setRemoving] = useState(false)
  const update = useUpdateFactoryJob()
  const remove = useRemoveFactoryJob()
  const confirm = factoryJobRemoveConfirmOf(name)
  const busy = update.isPending || remove.isPending
  const failure = update.error ?? remove.error
  const savedEnabled = saved.routine.enabled
  const locked = missing !== null && !form.enabled && !savedEnabled
  const blocker = factoryJobBlockerOf({
    draft: form,
    kind: saved.routine.jobKind ?? EJobKind.Custom,
    missing,
    savedEnabled,
  })

  const handleSave = () => {
    const changes = factoryJobUpdateOf({ job: saved, draft: form })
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
          onCheckedChange={(enabled) => setForm((held) => ({ ...held, enabled }))}
        />
      </Field>
      {missing === null ? null : (
        <p className="text-foreground/70">Needs {DATA_SOURCE_NAMES[missing]}</p>
      )}
      <div className="flex flex-col gap-2">
        <p className="font-medium">Schedule · {timezoneCityOf(timezone)}</p>
        <FactoryScheduleFields
          name={name}
          cron={form.cron}
          onCronChange={(cron) => setForm((held) => ({ ...held, cron }))}
        />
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
          onChange={(event) => {
            const instructions = event.target.value
            setForm((held) => ({ ...held, instructions }))
          }}
        />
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
