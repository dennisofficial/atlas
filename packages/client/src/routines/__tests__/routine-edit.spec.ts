import { describe, expect, it } from 'bun:test'

import { EPublisher } from '@dltech/atlas-core'
import type { Routine, RoutineUpdateInput } from '@dltech/atlas-protocol'

import type { RoutineDraft } from '../routine-draft'
import { routineEditOf, type RoutineEdit } from '../routine-edit'
import { heldRoutineEditOf, routineFormOf, type RoutineHeld } from '../routine-held'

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

const opened = routine()

const held = (
  patches: readonly Partial<RoutineDraft>[],
  over: Routine = opened,
): RoutineHeld | null =>
  patches.reduce<RoutineHeld | null>(
    (current, patch) => heldRoutineEditOf({ routine: over, held: current, patch }),
    null,
  )

const saved = (args: { mine: RoutineHeld | null; newest?: Routine }) => {
  const newest = args.newest ?? opened
  return routineEditOf({
    routine: newest,
    draft: routineFormOf({ routine: newest, held: args.mine }).draft,
  })
}

const sent = (patch: Partial<RoutineDraft>, over: Routine = opened) =>
  saved({ mine: held([patch], over), newest: over })

const only = (changes: Omit<RoutineUpdateInput, 'routineId'>): RoutineEdit => ({
  ok: true,
  update: { routineId: 'routine-1', ...changes },
})

const OPUS = { id: 'anthropic/claude-opus-5-5', effort: 'high', fast: false }

describe('routineEditOf', () => {
  it('sends nothing for a form nobody touched', () => {
    expect(saved({ mine: null })).toEqual({ ok: true, update: null })
  })

  it('sends only the pause of a pause', () => {
    expect(sent({ enabled: false })).toEqual(only({ enabled: false }))
  })

  it('sends only the field that changed', () => {
    expect(sent({ name: '  Nightly triage ' })).toEqual(only({ name: 'Nightly triage' }))
    expect(sent({ prompt: 'Only the API.' })).toEqual(only({ prompt: 'Only the API.' }))
    expect(sent({ timezone: 'Asia/Tokyo' })).toEqual(only({ timezone: 'Asia/Tokyo' }))
    expect(sent({ once: true })).toEqual(only({ once: true }))
    expect(sent({ publisher: EPublisher.AtlasBot })).toEqual(
      only({ publisher: EPublisher.AtlasBot }),
    )
  })

  it('sends the cron of a new schedule sentence', () => {
    expect(sent({ when: 'every day at 9am' })).toEqual(only({ cron: '0 9 * * *' }))
    expect(sent({ when: 'every day at 9am', cron: null })).toEqual(only({ cron: '0 9 * * *' }))
  })

  it('sends nothing when the schedule only says the same in other words', () => {
    expect(sent({ when: 'every weekday at 7am' })).toEqual({ ok: true, update: null })
  })

  it('sends the model, its effort and its speed together', () => {
    const pinned = routine({ model: OPUS.id, effort: 'high', fast: false })

    expect(sent({ model: OPUS })).toEqual(only({ model: OPUS.id, effort: 'high', fast: false }))
    expect(sent({ model: { ...OPUS, effort: 'low' } }, pinned)).toEqual(
      only({ model: OPUS.id, effort: 'low', fast: false }),
    )
    expect(sent({ model: { id: '', effort: '', fast: false } }, pinned)).toEqual(
      only({ model: null, effort: null, fast: null }),
    )
  })

  it('refuses what the routine form refuses', () => {
    expect(sent({ name: ' ' })).toEqual({ ok: false, reason: 'Give the routine a name' })
    expect(sent({ timezone: 'Mars/Base' })).toEqual({
      ok: false,
      reason: 'Unknown timezone: Mars/Base',
    })
  })

  it('sends nothing for a change that was taken back', () => {
    const mine = held([{ name: 'Nightly' }, { name: 'Morning triage' }])
    expect(saved({ mine })).toEqual({ ok: true, update: null })
  })
})

describe('routineFormOf', () => {
  const newest = routine({
    prompt: 'Summarise the issues instead.',
    cron: '0 9 * * *',
    enabled: false,
    publisher: EPublisher.AtlasBot,
    model: OPUS.id,
    effort: 'high',
    fast: false,
  })

  it('lets untouched fields follow the newest routine and saves only mine', () => {
    const mine = held([{ name: 'Nightly triage' }])
    const form = routineFormOf({ routine: newest, held: mine })

    expect(form.draft).toMatchObject({
      name: 'Nightly triage',
      prompt: 'Summarise the issues instead.',
      when: 'Every day at 09:00',
      enabled: false,
      publisher: EPublisher.AtlasBot,
      model: OPUS,
    })
    expect(form.conflicts.size).toBe(0)
    expect(saved({ mine, newest })).toEqual(only({ name: 'Nightly triage' }))
  })

  it('keeps my value and names the field both sides changed', () => {
    const mine = held([{ prompt: 'Only the API.' }, { when: 'every day at 6am' }])
    const form = routineFormOf({ routine: newest, held: mine })

    expect([...form.conflicts]).toEqual(['prompt', 'when'])
    expect(saved({ mine, newest })).toEqual(only({ prompt: 'Only the API.', cron: '0 6 * * *' }))
  })

  it('names a model both sides changed, and not one only I changed', () => {
    const mine = held([{ model: { ...OPUS, effort: 'low' } }])

    expect(routineFormOf({ routine: opened, held: mine }).conflicts.size).toBe(0)
    expect([...routineFormOf({ routine: newest, held: mine }).conflicts]).toEqual(['model'])
  })
})
