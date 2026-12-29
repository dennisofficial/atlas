import {
  DEFAULT_SCHEDULE_FIELDS,
  dateAt,
  type DraftSchedule,
  ESchedulePreset,
  ESchedulePreview,
  fieldsOfCron,
  fieldsWithPreset,
  type RoutineDraft,
  type ScheduleFields,
  scheduleChoiceItems,
  scheduleNumberOf,
  scheduleOfDraft,
  schedulePhraseOf,
  schedulePreviewOf,
  scheduleSummaryIsExact,
  takesTimeOfDay,
} from '@dltech/atlas-client/routines'
import { router } from 'expo-router'
import { useState } from 'react'

import { ChoiceRow } from '../../settings/choice-row'
import { FieldRow } from '../../settings/field-row'
import { FormMessage } from '../../settings/form-message'
import { NavRow, Section } from '../../settings/settings-parts'
import { SwitchRow } from '../../settings/switch-row'
import { ROUTINE_TIMEZONE_ROUTE } from '../routine-routes'
import { formStyles } from './form-styles'
import { TimeOfDayRow } from './time-of-day-row'

const APPROXIMATION_NOTE =
  'The sentence above only approximates this expression, which runs on a pattern it cannot spell out: the expression is saved back exactly as it is unless you change the field.'

const UNKNOWN_CRON_NOTE = 'Atlas does not understand this schedule yet'

const EXAMPLES_NOTE =
  'Say it the way you would say it: “every weekday at 7am”, “every 15 minutes”, “first of the month at 8”, “January 5 at 2pm”. Runs start at the same wall-clock time in the time zone below.'

const presetOf = (value: string): ESchedulePreset | undefined =>
  Object.values(ESchedulePreset).find((preset) => preset === value)

const scheduleFieldsOf = ({
  draft,
  schedule,
  keepsCustom,
}: {
  draft: RoutineDraft
  schedule: DraftSchedule
  keepsCustom: boolean
}): ScheduleFields => {
  if (keepsCustom) {
    return { ...DEFAULT_SCHEDULE_FIELDS, preset: ESchedulePreset.Custom, custom: draft.when }
  }
  return schedule.ok ? fieldsOfCron(schedule.cron) : DEFAULT_SCHEDULE_FIELDS
}

const previewTextOf = ({
  cron,
  timezone,
  once,
}: {
  cron: string
  timezone: string
  once: boolean
}) => {
  const preview = schedulePreviewOf({ cron, timezone, once, from: Date.now() })
  if (preview.kind === ESchedulePreview.UnknownCron)
    return { text: UNKNOWN_CRON_NOTE, error: false }
  if (preview.kind === ESchedulePreview.UnknownTimezone) {
    return { text: preview.message, error: true }
  }
  const runs = preview.occurrences.map((iso) => dateAt({ iso, timeZone: timezone }))
  const lines = [
    preview.summary,
    ...(runs.length === 0 ? [] : ['', preview.title, ...runs]),
    ...(preview.runsPerDay > 1 ? [`${preview.runsPerDay} runs a day`] : []),
  ]
  return { text: lines.join('\n'), error: false }
}

const ScheduleRows = ({
  fields,
  onChange,
}: {
  fields: ScheduleFields
  onChange: (next: ScheduleFields) => void
}) => {
  const patch = (next: Partial<ScheduleFields>) => onChange({ ...fields, ...next })
  const handlePreset = (value: string) => {
    const preset = presetOf(value)
    if (preset !== undefined) onChange(fieldsWithPreset(fields, preset))
  }
  return (
    <>
      <ChoiceRow
        label="Repeat"
        value={String(fields.preset)}
        options={scheduleChoiceItems.presets}
        onChange={handlePreset}
      />
      {fields.preset === ESchedulePreset.Weekly ? (
        <ChoiceRow
          label="On"
          value={String(fields.weekday)}
          options={scheduleChoiceItems.weekdays}
          onChange={(next) =>
            patch({ weekday: scheduleNumberOf({ next, fallback: fields.weekday }) })
          }
        />
      ) : null}
      {fields.preset === ESchedulePreset.Monthly ? (
        <ChoiceRow
          label="On"
          value={String(fields.dayOfMonth)}
          options={scheduleChoiceItems.days}
          onChange={(next) =>
            patch({ dayOfMonth: scheduleNumberOf({ next, fallback: fields.dayOfMonth }) })
          }
        />
      ) : null}
      {takesTimeOfDay(fields.preset) ? <TimeOfDayRow fields={fields} onChange={onChange} /> : null}
      {fields.preset === ESchedulePreset.EveryMinutes ? (
        <ChoiceRow
          label="How often"
          value={String(fields.intervalMinutes)}
          options={scheduleChoiceItems.minuteIntervals}
          onChange={(next) =>
            patch({ intervalMinutes: scheduleNumberOf({ next, fallback: fields.intervalMinutes }) })
          }
        />
      ) : null}
      {fields.preset === ESchedulePreset.EveryHours ? (
        <ChoiceRow
          label="How often"
          value={String(fields.intervalHours)}
          options={scheduleChoiceItems.hourIntervals}
          onChange={(next) =>
            patch({ intervalHours: scheduleNumberOf({ next, fallback: fields.intervalHours }) })
          }
        />
      ) : null}
      {fields.preset === ESchedulePreset.Custom ? (
        <FieldRow
          label="Expression"
          placeholder="0 7 * * 1-5"
          value={fields.custom}
          onChangeText={(custom) => patch({ custom })}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={120}
          style={formStyles.mono}
          hint="minute hour day-of-month month weekday, read in the time zone below."
        />
      ) : null}
    </>
  )
}

export const RoutineScheduleSection = ({
  draft,
  patch,
}: {
  draft: RoutineDraft
  patch: (changes: Partial<RoutineDraft>) => void
}) => {
  const [customWhen, setCustomWhen] = useState<string | null>(null)
  const schedule = scheduleOfDraft(draft)
  const fields = scheduleFieldsOf({ draft, schedule, keepsCustom: customWhen === draft.when })
  const preview = schedule.ok
    ? previewTextOf({ cron: schedule.cron, timezone: draft.timezone, once: draft.once })
    : null
  const handleFields = (next: ScheduleFields) => {
    const custom = next.preset === ESchedulePreset.Custom
    const when = custom ? next.custom : schedulePhraseOf(next)
    setCustomWhen(custom ? when : null)
    patch({ when, cron: null })
  }
  return (
    <>
      <Section title="Schedule">
        <FieldRow
          label="When"
          placeholder="every weekday at 7am"
          value={draft.when}
          onChangeText={(when) => patch({ when })}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={120}
          error={schedule.ok ? undefined : schedule.reason}
          hint={
            schedule.ok && !scheduleSummaryIsExact(schedule.cron)
              ? APPROXIMATION_NOTE
              : EXAMPLES_NOTE
          }
        />
        <ScheduleRows fields={fields} onChange={handleFields} />
        <SwitchRow
          label="Run once"
          detail="Runs at the next matching time, then turns off."
          value={draft.once}
          onValueChange={(once) => patch({ once })}
        />
        <NavRow
          label="Time zone"
          value={draft.timezone}
          onPress={() => router.push(ROUTINE_TIMEZONE_ROUTE)}
        />
      </Section>
      {preview === null ? null : <FormMessage error={preview.error} text={preview.text} />}
    </>
  )
}
