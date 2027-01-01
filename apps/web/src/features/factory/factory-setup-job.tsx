'use client'

import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'

import {
  type FactorySetupJob,
  factoryJobSwitchLockedOf,
  factoryOtherZoneOf,
  jobScheduleShortOf,
} from '@dltech/atlas-client/factory'
import { DATA_SOURCE_NAMES } from '@dltech/atlas-core'
import { Field, FieldLabel } from '@dltech/atlas-ui/components/field'
import { Switch } from '@dltech/atlas-ui/components/switch'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { ConflictNote } from '@/features/routines/parts/conflict-note'
import { FactoryScheduleFields } from './factory-schedule-fields'

export type FactoryJobPatch = Partial<Pick<FactorySetupJob, 'enabled' | 'cron'>>

export function FactorySetupJobRow({
  job,
  heading,
  conflict,
  onChange,
}: {
  job: FactorySetupJob
  heading: string
  conflict: boolean
  onChange: (patch: FactoryJobPatch) => void
}) {
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  const missing = job.missing === null ? null : DATA_SOURCE_NAMES[job.missing]
  const otherZone = factoryOtherZoneOf({ zone: job.timezone, heading })
  const noteClass = cn(
    'text-[13px] text-foreground/70',
    job.enabled && 'max-sm:-mt-2 max-sm:w-full max-sm:ps-11 max-sm:pb-2',
  )
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1.5 py-1.5 max-sm:py-0">
      <Field orientation="horizontal" className="min-h-11 min-w-[9rem] flex-1 sm:min-w-[15rem]">
        <Switch
          id={id}
          className="me-1"
          aria-label={job.name}
          disabled={factoryJobSwitchLockedOf(job)}
          checked={job.enabled}
          onCheckedChange={(enabled) => onChange({ enabled })}
        />
        <FieldLabel htmlFor={id} className="flex min-h-11 min-w-0 items-center">
          <span className="flex min-w-0 flex-col items-start gap-0.5">
            <span className="wrap-anywhere">{job.name}</span>
            <span
              className={cn(
                'line-clamp-2 text-[13px] font-normal text-foreground/70 wrap-anywhere',
                (!expanded || !job.enabled) && 'max-sm:hidden',
              )}
            >
              {job.description}
            </span>
          </span>
        </FieldLabel>
      </Field>
      {job.enabled ? (
        <>
          <button
            type="button"
            className="flex min-h-11 items-center gap-1 rounded-md text-[13px] text-foreground/75 outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
            aria-label={`Edit ${job.name} schedule, ${jobScheduleShortOf(job.cron)}`}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {jobScheduleShortOf(job.cron)}
            <ChevronDown aria-hidden className={cn('size-3.5', expanded && 'rotate-180')} />
          </button>
          <div className={cn(!expanded && 'max-sm:hidden', 'max-sm:pb-2')}>
            <FactoryScheduleFields
              name={job.name}
              cron={job.cron}
              onCronChange={(cron) => onChange({ cron })}
            />
          </div>
        </>
      ) : null}
      {otherZone === null ? null : <span className={noteClass}>Runs on {otherZone}</span>}
      {missing === null ? null : <span className={noteClass}>Needs {missing}</span>}
      {conflict ? (
        <div className="w-full max-sm:-mt-2 max-sm:ps-11 max-sm:pb-2">
          <ConflictNote />
        </div>
      ) : null}
    </li>
  )
}
