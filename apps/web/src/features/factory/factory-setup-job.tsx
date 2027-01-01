'use client'

import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'

import {
  EJobFrequency,
  type FactorySetupJob,
  JOB_FREQUENCY_OPTIONS,
  jobCronOf,
  jobScheduleOf,
  jobScheduleShortOf,
} from '@dltech/atlas-client/factory'
import { scheduleSummaryOf } from '@dltech/atlas-client/routines'
import { DATA_SOURCE_NAMES } from '@dltech/atlas-core'
import { Field, FieldLabel } from '@dltech/atlas-ui/components/field'
import { Input } from '@dltech/atlas-ui/components/input'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'
import { Switch } from '@dltech/atlas-ui/components/switch'
import { cn } from '@dltech/atlas-ui/lib/utils'

export type FactoryJobPatch = Partial<Pick<FactorySetupJob, 'enabled' | 'cron'>>

function Schedule({
  job,
  onChange,
}: {
  job: FactorySetupJob
  onChange: (patch: FactoryJobPatch) => void
}) {
  const { frequency, time } = jobScheduleOf(job.cron)
  if (frequency === EJobFrequency.Other) {
    return <span className="text-[13px] text-foreground/70">{scheduleSummaryOf(job.cron)}</span>
  }
  const handleChange = (next: { frequency: EJobFrequency; time: string }) =>
    onChange({ cron: jobCronOf({ cron: job.cron, ...next }) })
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <NativeSelect
        aria-label={`${job.name} frequency`}
        value={frequency}
        onChange={(event) => {
          const chosen = JOB_FREQUENCY_OPTIONS.find((entry) => entry.value === event.target.value)
          if (chosen !== undefined) handleChange({ frequency: chosen.value, time })
        }}
      >
        {JOB_FREQUENCY_OPTIONS.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Input
        aria-label={`${job.name} start time`}
        className="w-fit"
        type="time"
        required
        value={time}
        onChange={(event) => handleChange({ frequency, time: event.target.value })}
      />
    </div>
  )
}

export function FactorySetupJobRow({
  job,
  onChange,
}: {
  job: FactorySetupJob
  onChange: (patch: FactoryJobPatch) => void
}) {
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  const missing = job.missing === null ? null : DATA_SOURCE_NAMES[job.missing]
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1.5 py-1.5 max-sm:py-0">
      <Field
        orientation="horizontal"
        className="min-h-11 min-w-[9rem] flex-1 gap-3 sm:min-w-[15rem]"
      >
        <Switch
          id={id}
          aria-label={job.name}
          disabled={missing !== null}
          checked={job.enabled}
          onCheckedChange={(enabled) => onChange({ enabled })}
        />
        <FieldLabel
          htmlFor={id}
          className="flex min-h-11 min-w-0 flex-col items-start justify-center gap-0.5"
        >
          <span className="wrap-anywhere">{job.name}</span>
          <span
            className={cn(
              'line-clamp-2 text-[13px] font-normal text-foreground/70 wrap-anywhere',
              (!expanded || !job.enabled) && 'max-sm:hidden',
            )}
          >
            {job.description}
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
            <Schedule job={job} onChange={onChange} />
          </div>
        </>
      ) : null}
      {missing === null ? null : (
        <span className="text-[13px] text-foreground/70">Needs {missing}</span>
      )}
    </li>
  )
}
