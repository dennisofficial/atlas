import { describe, expect, it } from 'bun:test'

import { EPublisher } from '@dltech/atlas-core'
import type { Routine } from '@dltech/atlas-protocol'

import {
  draftOf,
  modelPatchOf,
  routineSaveOf,
  scheduleOfDraft,
  type RoutineDraft,
} from '../routine-draft'

const routine = (patch: Partial<Routine> = {}): Routine => ({
  routineId: 'routine-1',
  projectId: 'project-1',
  name: 'Morning triage',
  prompt: 'Summarise the PRs that changed overnight.',
  cron: '0 7 * * 1-5',
  timezone: 'Europe/London',
  once: false,
  publisher: EPublisher.Operator,
  enabled: true,
  model: null,
  effort: null,
  fast: null,
  nextRunAt: '2026-11-12T07:00:00.000Z',
  lastRunAt: null,
  lastSessionId: null,
  createdAt: '2026-11-10T00:00:00.000Z',
  updatedAt: '2026-11-10T00:00:00.000Z',
  ...patch,
})

describe('draftOf', () => {
  it('opens a new routine in the user default timezone with a sentence, not a cron', () => {
    const draft = draftOf(undefined, { projectId: 'project-1', defaultTimezone: 'Asia/Tokyo' })
    expect(draft.timezone).toBe('Asia/Tokyo')
    expect(draft.when).toBe('Every weekday at 07:00')
    expect(draft.model.id).toBe('')
  })

  it('opens an existing routine as the sentence its cron means', () => {
    expect(draftOf(routine(), { projectId: '', defaultTimezone: 'UTC' }).when).toBe(
      'Every weekday at 07:00',
    )
    expect(
      draftOf(routine({ cron: '0 */6 * * *' }), { projectId: '', defaultTimezone: 'UTC' }).when,
    ).toBe('Every 6 hours')
    expect(
      draftOf(routine({ cron: '30 8 1 * *' }), { projectId: '', defaultTimezone: 'UTC' }).when,
    ).toBe('Monthly on the 1st at 08:30')
  })

  it('keeps the routine timezone over the user default', () => {
    const draft = draftOf(routine({ timezone: 'America/New_York' }), {
      projectId: '',
      defaultTimezone: 'Europe/London',
    })
    expect(draft.timezone).toBe('America/New_York')
  })

  it('carries the stored model choice back into the picker', () => {
    const draft = draftOf(routine({ model: 'fable-5.5', effort: 'high', fast: true }), {
      projectId: '',
      defaultTimezone: 'UTC',
    })
    expect(draft.model).toEqual({ id: 'fable-5.5', effort: 'high', fast: true })
  })
})

const draftWithWhen = (when: string): RoutineDraft => ({
  ...draftOf(routine(), { projectId: '', defaultTimezone: 'UTC' }),
  when,
})

const savedCronOf = (cron: string): string | undefined => {
  const draft = draftOf(routine({ cron }), { projectId: '', defaultTimezone: 'UTC' })
  const saved = scheduleOfDraft(draft)
  return saved.ok ? saved.cron : undefined
}

describe('scheduleOfDraft', () => {
  const awkward = [
    '*/7 * * * *',
    '0 9 * * 1,3,5',
    '30 4 1,15 * *',
    '0 0 1 * 0',
    '1-56/5 * * * *',
    '0 1-22/3 * * *',
    '0 0 * * 7',
  ]

  it('writes an unedited schedule back byte identical', () => {
    expect(awkward.map(savedCronOf)).toEqual(awkward)
  })

  it('re-derives the expression once the sentence changes', () => {
    expect(scheduleOfDraft(draftWithWhen('every day at 6am'))).toEqual({
      ok: true,
      cron: '0 6 * * *',
    })
  })

  it('refuses a sentence it cannot read', () => {
    expect(scheduleOfDraft(draftWithWhen('whenever I feel like it')).ok).toBe(false)
  })

  it('derives the default schedule of a routine that was never loaded', () => {
    const draft = draftOf(undefined, { projectId: 'project-1', defaultTimezone: 'UTC' })
    expect(scheduleOfDraft(draft)).toEqual({ ok: true, cron: '0 7 * * 1-5' })
  })
})

describe('a one-time draft', () => {
  const dated = routine({ cron: '30 14 5 1 *', once: true })

  it('opens as its date and saves back unchanged', () => {
    const draft = draftOf(dated, { projectId: '', defaultTimezone: 'UTC' })
    expect(draft.once).toBe(true)
    expect(draft.when).toBe('Every January 5 at 14:30')
    expect(scheduleOfDraft(draft)).toEqual({ ok: true, cron: '30 14 5 1 *' })
  })

  it('is off for a new routine', () => {
    expect(draftOf(undefined, { projectId: 'p1', defaultTimezone: 'UTC' }).once).toBe(false)
  })
})

describe('the publisher of a draft', () => {
  const context = { projectId: 'project-1', defaultTimezone: 'UTC' }
  const filled = (draft: RoutineDraft): RoutineDraft => ({ ...draft, name: 'n', prompt: 'p' })
  const savedBody = (draft: RoutineDraft) => {
    const save = routineSaveOf(filled(draft))
    if (!save.ok) throw new Error(save.reason)
    return save.body
  }

  it('is the operator for a new routine and is left out of the save', () => {
    const draft = draftOf(undefined, context)
    expect(draft.publisher).toBe(EPublisher.Operator)
    expect(savedBody(draft)).not.toHaveProperty('publisher')
  })

  it('is sent for a new routine that picks the Atlas bot', () => {
    const draft = { ...draftOf(undefined, context), publisher: EPublisher.AtlasBot }
    expect(savedBody(draft).publisher).toBe(EPublisher.AtlasBot)
  })

  it('is left out of a save that does not change it', () => {
    const draft = draftOf(routine({ publisher: EPublisher.AtlasBot }), context)
    expect(draft.publisher).toBe(EPublisher.AtlasBot)
    expect(savedBody(draft)).not.toHaveProperty('publisher')
  })

  it('is sent when it changes back to the operator', () => {
    const draft = draftOf(routine({ publisher: EPublisher.AtlasBot }), context)
    expect(savedBody({ ...draft, publisher: EPublisher.Operator }).publisher).toBe(
      EPublisher.Operator,
    )
  })

  it('is the operator for a routine a server sends without one', () => {
    const { publisher: _publisher, ...older } = routine()
    expect(draftOf(older as Routine, context).publisher).toBe(EPublisher.Operator)
  })
})

describe('the switch of a draft', () => {
  const context = { projectId: 'project-1', defaultTimezone: 'UTC' }
  const savedBody = (draft: RoutineDraft) => {
    const save = routineSaveOf(draft)
    if (!save.ok) throw new Error(save.reason)
    return save.body
  }

  it('is on for a new routine and left out of the save', () => {
    const draft = { ...draftOf(undefined, context), name: 'n', prompt: 'p' }
    expect(draft.enabled).toBe(true)
    expect(savedBody(draft)).not.toHaveProperty('enabled')
  })

  it('keeps a paused routine paused unless it is switched on', () => {
    const draft = draftOf(routine({ enabled: false }), context)
    expect(savedBody(draft)).not.toHaveProperty('enabled')
    expect(savedBody({ ...draft, enabled: true }).enabled).toBe(true)
  })

  it('sends the pause', () => {
    const draft = draftOf(routine(), context)
    expect(savedBody({ ...draft, enabled: false }).enabled).toBe(false)
  })
})

describe('modelPatchOf', () => {
  it('clears every model field when the routine follows the account default', () => {
    expect(modelPatchOf({ id: '', effort: 'medium', fast: false })).toEqual({
      model: null,
      effort: null,
      fast: null,
    })
  })

  it('sends the model with its effort and fast flag', () => {
    expect(modelPatchOf({ id: 'opus-5.5', effort: 'high', fast: true })).toEqual({
      model: 'opus-5.5',
      effort: 'high',
      fast: true,
    })
  })
})
