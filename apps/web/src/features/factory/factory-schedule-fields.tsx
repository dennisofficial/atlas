'use client'

import {
  EJobFrequency,
  JOB_FREQUENCY_OPTIONS,
  jobCronOf,
  jobScheduleOf,
} from '@dltech/atlas-client/factory'
import { scheduleSummaryOf } from '@dltech/atlas-client/routines'
import { Input } from '@dltech/atlas-ui/components/input'
import { NativeSelect, NativeSelectOption } from '@dltech/atlas-ui/components/native-select'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { TOUCH_CONTROL_CLASS, TOUCH_SELECT_CLASS } from './factory-touch'

export function FactoryScheduleFields({
  name,
  cron,
  onCronChange,
}: {
  name: string
  cron: string
  onCronChange: (cron: string) => void
}) {
  const { frequency, time } = jobScheduleOf(cron)
  if (frequency === EJobFrequency.Other) {
    return <span className="text-[13px] text-foreground/70">{scheduleSummaryOf(cron)}</span>
  }
  const handleChange = (next: { frequency: EJobFrequency; time: string }) =>
    onCronChange(jobCronOf({ cron, ...next }))
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2">
      <NativeSelect
        className={TOUCH_SELECT_CLASS}
        aria-label={`${name} frequency`}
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
        aria-label={`${name} start time`}
        className={cn('w-fit', TOUCH_CONTROL_CLASS)}
        type="time"
        required
        value={time}
        onChange={(event) => handleChange({ frequency, time: event.target.value })}
      />
    </div>
  )
}
