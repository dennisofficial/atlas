import { describe, expect, it } from 'bun:test'

import { draftOf, routineSaveOf, type RoutineDraft } from '../routine-draft'
import {
  DEFAULT_SCHEDULE_FIELDS,
  ESchedulePreset,
  scheduleChoiceItems,
  scheduleNumberOf,
  schedulePhraseOf,
} from '../routine-schedule-fields'
import { ESchedulePreview, schedulePreviewOf } from '../routine-schedule-preview'

const filled = (patch: Partial<RoutineDraft> = {}): RoutineDraft => ({
  ...draftOf(undefined, { projectId: 'project-1', defaultTimezone: 'Europe/London' }),
  name: '  Morning triage  ',
  prompt: 'Summarise the PRs.',
  ...patch,
})

describe('routineSaveOf', () => {
  it('names each missing piece in order', () => {
    expect(routineSaveOf(filled({ name: ' ' }))).toEqual({
      ok: false,
      reason: 'Give the routine a name',
    })
    expect(routineSaveOf(filled({ prompt: '\n' }))).toEqual({
      ok: false,
      reason: 'Write the prompt the routine sends',
    })
    expect(routineSaveOf(filled({ when: 'whenever I feel like it' })).ok).toBe(false)
    expect(routineSaveOf(filled({ timezone: ' ' }))).toEqual({
      ok: false,
      reason: 'Give the routine a timezone, like Europe/London',
    })
    expect(routineSaveOf(filled({ timezone: 'Mars/Base' }))).toEqual({
      ok: false,
      reason: 'Unknown timezone: Mars/Base',
    })
  })

  it('trims the body and clears an unset model', () => {
    expect(routineSaveOf(filled({ timezone: ' Europe/London ' }))).toEqual({
      ok: true,
      body: {
        name: 'Morning triage',
        prompt: 'Summarise the PRs.',
        cron: '0 7 * * 1-5',
        timezone: 'Europe/London',
        once: false,
        model: null,
        effort: null,
        fast: null,
      },
    })
  })

  it('sends a pinned model and drops an empty effort', () => {
    const save = routineSaveOf(filled({ model: { id: 'opus-5.5', effort: '', fast: true } }))
    expect(save.ok && save.body).toMatchObject({ model: 'opus-5.5', effort: null, fast: true })
  })
})

describe('schedulePhraseOf', () => {
  it('speaks a preset and keeps a custom expression', () => {
    expect(schedulePhraseOf(DEFAULT_SCHEDULE_FIELDS)).toBe('Every weekday at 07:00')
    expect(
      schedulePhraseOf({
        ...DEFAULT_SCHEDULE_FIELDS,
        preset: ESchedulePreset.Custom,
        custom: ' 0 9 * * 1 ',
      }),
    ).toBe('0 9 * * 1')
  })
})

describe('scheduleChoiceItems', () => {
  it('labels every choice list', () => {
    expect(scheduleChoiceItems.presets[0]?.value).toBe(ESchedulePreset.Daily)
    expect(scheduleChoiceItems.days).toHaveLength(31)
    expect(scheduleChoiceItems.days[0]).toEqual({ value: '1', label: 'Day 1' })
    expect(scheduleChoiceItems.weekdays[1]?.value).toBe('1')
    expect(scheduleChoiceItems.minuteIntervals[0]).toEqual({
      value: '5',
      label: 'Every 5 minutes',
    })
    expect(scheduleChoiceItems.hourIntervals[0]).toEqual({ value: '1', label: 'Every hour' })
    expect(scheduleChoiceItems.hourIntervals[1]).toEqual({ value: '2', label: 'Every 2 hours' })
  })
})

describe('scheduleNumberOf', () => {
  it('keeps the fallback for anything but a positive integer', () => {
    expect(scheduleNumberOf({ next: '4', fallback: 1 })).toBe(4)
    expect(scheduleNumberOf({ next: '0', fallback: 1 })).toBe(1)
    expect(scheduleNumberOf({ next: 'x', fallback: 1 })).toBe(1)
  })
})

describe('schedulePreviewOf', () => {
  const from = Date.parse('2026-12-09T00:00:00.000Z')

  it('refuses a cron it cannot read', () => {
    expect(schedulePreviewOf({ cron: 'nope', timezone: 'UTC', from })).toEqual({
      kind: ESchedulePreview.UnknownCron,
    })
  })

  it('explains a missing or unknown timezone', () => {
    expect(schedulePreviewOf({ cron: '0 7 * * *', timezone: '', from })).toEqual({
      kind: ESchedulePreview.UnknownTimezone,
      message: 'Give the routine a timezone, like Europe/London',
    })
    expect(schedulePreviewOf({ cron: '0 7 * * *', timezone: 'Mars/Base', from })).toEqual({
      kind: ESchedulePreview.UnknownTimezone,
      message: 'Unknown timezone: Mars/Base',
    })
  })

  it('lists the next runs with the summary', () => {
    const preview = schedulePreviewOf({ cron: '0 */6 * * *', timezone: 'UTC', from })
    expect(preview).toMatchObject({
      kind: ESchedulePreview.Ready,
      summary: 'Every 6 hours, UTC',
      runsPerDay: 4,
    })
    expect(preview.kind === ESchedulePreview.Ready && preview.occurrences).toHaveLength(3)
  })

  it('shows the single run of a one-time schedule', () => {
    expect(schedulePreviewOf({ cron: '0 9 * * *', timezone: 'UTC', once: true, from })).toEqual({
      kind: ESchedulePreview.Ready,
      summary: 'One time, UTC',
      title: 'Runs once',
      occurrences: ['2026-12-09T09:00:00.000Z'],
      runsPerDay: 1,
    })
  })
})
