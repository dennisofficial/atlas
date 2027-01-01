import { describe, expect, it } from 'bun:test'

import {
  factoryJobFormOf,
  type FactoryJobHeld,
  factoryJobUpdateOf,
  heldFactoryJobEditOf,
  type FactoryJobDraft,
} from '../index'
import { jobOf } from './fixtures'

const opened = jobOf({ instructions: 'Check it.' })
const moved = jobOf({ instructions: 'Only the API.', cron: '0 6 * * *', enabled: false })
const { routineId } = opened.routine

const edited = (patch: Partial<FactoryJobDraft>): FactoryJobHeld =>
  heldFactoryJobEditOf({ job: opened, held: null, patch })

describe('a job form over a newer job', () => {
  it('follows the newest job in every field nobody edited', () => {
    const form = factoryJobFormOf({ job: moved, held: null })

    expect(form.draft).toEqual({ enabled: false, cron: '0 6 * * *', instructions: 'Only the API.' })
    expect(form.conflicts.size).toBe(0)
  })

  it('keeps an edited field and sends that field alone', () => {
    const held = edited({ instructions: 'Check twice.' })
    const newer = jobOf({ instructions: 'Check it.', cron: '0 6 * * *', enabled: false })
    const form = factoryJobFormOf({ job: newer, held })

    expect(form.draft).toEqual({ enabled: false, cron: '0 6 * * *', instructions: 'Check twice.' })
    expect(form.conflicts.size).toBe(0)
    expect(factoryJobUpdateOf({ job: newer, draft: form.draft })).toStrictEqual({
      routineId,
      prompt: 'Check twice.',
    })
  })

  it('names a field both sides changed and keeps the value of the operator', () => {
    const form = factoryJobFormOf({ job: moved, held: edited({ cron: '0 8 * * *' }) })

    expect(form.draft.cron).toBe('0 8 * * *')
    expect([...form.conflicts]).toEqual(['cron'])
  })

  it('has no note when both chose the same value', () => {
    const form = factoryJobFormOf({ job: moved, held: edited({ enabled: false }) })

    expect(form.conflicts.size).toBe(0)
    expect(factoryJobUpdateOf({ job: moved, draft: form.draft })).toBeNull()
  })

  it('drops the note once the operator edits that field again', () => {
    const held = edited({ cron: '0 8 * * *' })
    const again = heldFactoryJobEditOf({ job: moved, held, patch: { cron: '0 10 * * *' } })

    expect(factoryJobFormOf({ job: moved, held: again }).conflicts.size).toBe(0)
    expect(factoryJobFormOf({ job: moved, held: again }).draft.cron).toBe('0 10 * * *')
  })

  it('treats an edit that was put back as untouched', () => {
    const held = edited({ instructions: 'Check twice.' })
    const back = heldFactoryJobEditOf({
      job: opened,
      held,
      patch: { instructions: 'Check it.' },
    })

    expect(factoryJobFormOf({ job: moved, held: back }).draft.instructions).toBe('Only the API.')
  })

  it('does not count a change that repeats the shown value as an edit', () => {
    const held = edited({ cron: opened.routine.cron })

    expect(factoryJobFormOf({ job: moved, held }).draft.cron).toBe('0 6 * * *')
  })

  it('keeps the note when a field fires again with the value already shown', () => {
    const held = edited({ cron: '0 8 * * *' })
    const repeated = heldFactoryJobEditOf({ job: moved, held, patch: { cron: '0 8 * * *' } })

    expect([...factoryJobFormOf({ job: moved, held: repeated }).conflicts]).toEqual(['cron'])
  })
})
