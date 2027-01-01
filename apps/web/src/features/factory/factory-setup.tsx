'use client'

import { CalendarClock, Check } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { z } from 'zod'

import {
  enabledJobCountOf,
  factorySetupBlockerOf,
  factoryTurnOnInputOf,
  NO_FACTORY_CONFLICTS,
  timezoneLabelOf,
  withCustomJobAdded,
  withJobChanged,
  withRepositoryPolicy,
} from '@dltech/atlas-client/factory'
import type { FactoryView } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import { FieldLegend, FieldSet } from '@dltech/atlas-ui/components/field'

import {
  ROUTINE_TIMEZONE_KEY,
  routineTimezoneOf,
} from '@/features/settings/data/personal/routine-settings'
import { messageOf } from '@/features/threads/data/message-of'
import { useCloudSettings } from '@/lib/cloud-settings'
import { EQueryState } from '@/lib/use-cloud-query'

import { useTurnOffFactory, useTurnOnFactory } from './data/factory-api'
import { FactorySetupCustomJob } from './factory-setup-custom'
import { FactorySetupJobRow } from './factory-setup-job'
import { FactorySetupShared } from './factory-setup-shared'
import { FactoryTurnOff } from './factory-turn-off'
import { useFactorySetupDraft } from './use-factory-setup-draft'

export function FactorySetup({
  view,
  onDone,
  onCancel,
}: {
  view: FactoryView
  onDone: () => void
  onCancel: () => void
}) {
  const { projectId, projectName } = view
  const turningOn = view.factory === null || !view.factory.enabled
  const settings = useCloudSettings()
  const turnOn = useTurnOnFactory()
  const turnOff = useTurnOffFactory()
  const { draft, conflicts, edit, reset } = useFactorySetupDraft(view)
  const [addingJob, setAddingJob] = useState(false)

  const existingZone = view.jobs[0]?.routine.timezone
  const timezone =
    existingZone ??
    routineTimezoneOf(settings.read({ key: ROUTINE_TIMEZONE_KEY, schema: z.string() }))
  const zoneLoading = existingZone === undefined && settings.query.state === EQueryState.Loading
  const count = enabledJobCountOf(draft)
  const blocker = factorySetupBlockerOf({ draft, turningOn })
  const notice = blocker ?? (count === 0 ? 'All jobs will be paused.' : null)
  const busy = turnOn.isPending || turnOff.isPending
  const blocked = busy || zoneLoading || addingJob || blocker !== null
  const failure = turnOn.error ?? turnOff.error
  const shownConflicts = turnOn.isPending ? NO_FACTORY_CONFLICTS : conflicts

  const handleSubmit = () => {
    if (blocked) return
    turnOn
      .mutateAsync(factoryTurnOnInputOf({ draft, projectId, timezone }))
      .then(() => {
        reset()
        toast.success(turningOn ? 'Factory is on.' : 'Factory settings saved.')
        onDone()
      })
      .catch(() => {})
  }

  const handleTurnOff = () => {
    turnOff
      .mutateAsync(projectId)
      .then(() => {
        toast.success('Factory is off.')
        onDone()
      })
      .catch(() => {})
  }

  return (
    <form
      className="flex flex-col gap-4 max-sm:gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        handleSubmit()
      }}
    >
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-medium tracking-tight">
          {turningOn ? `Set up Factory for ${projectName}` : 'Factory settings'}
        </h1>
        <p className="text-foreground/75">Each job opens small PRs on its own schedule.</p>
      </div>
      <FieldSet>
        <FieldLegend className="w-full" variant="label">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Jobs <span className="text-foreground/70">· {count} on</span>
            </span>
            <span className="flex items-center gap-1.5 text-xs font-normal text-foreground/70">
              <CalendarClock aria-hidden className="size-3.5" />
              {timezoneLabelOf(timezone)}
            </span>
          </span>
        </FieldLegend>
        <div className="flex flex-col gap-1.5">
          <ul className="divide-y divide-border/80 border-y">
            {draft.jobs.map((job) => (
              <FactorySetupJobRow
                key={job.key}
                job={job}
                heading={timezone}
                conflict={shownConflicts.jobs.has(job.key)}
                onChange={(patch) =>
                  edit((shown) => withJobChanged({ draft: shown, key: job.key, patch }))
                }
              />
            ))}
          </ul>
          <FactorySetupCustomJob
            draft={draft}
            open={addingJob}
            onOpenChange={setAddingJob}
            onAdd={(job) => {
              edit((shown) => withCustomJobAdded({ draft: shown, ...job }))
              setAddingJob(false)
            }}
          />
        </div>
      </FieldSet>
      <FactorySetupShared
        projectId={projectId}
        turningOn={turningOn}
        conflicts={shownConflicts}
        repositories={draft.repositories}
        openWorkLimit={draft.openWorkLimit}
        onPolicyChange={(change) =>
          edit((shown) => withRepositoryPolicy({ draft: shown, ...change }))
        }
        onLimitChange={(openWorkLimit) => edit((shown) => ({ ...shown, openWorkLimit }))}
      />
      {notice === null ? null : (
        <p role="status" className="text-xs text-warning">
          {notice}
        </p>
      )}
      {failure === null ? null : (
        <p role="alert" className="text-warning wrap-anywhere">
          {messageOf(failure)}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4 max-sm:pt-2">
        {turningOn ? null : <FactoryTurnOff busy={busy} onConfirm={handleTurnOff} />}
        <Button type="button" variant="ghost" className="max-md:min-h-11" onClick={onCancel}>
          {turningOn ? 'Not now' : 'Cancel'}
        </Button>
        <Button type="submit" className="max-md:min-h-11" disabled={blocked}>
          <Check data-icon="inline-start" />
          {turningOn ? 'Turn on factory' : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}
