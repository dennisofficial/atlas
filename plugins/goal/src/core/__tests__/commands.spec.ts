import { describe, expect, it } from 'bun:test'

import { ECommandGroup, ECommandRunsIn } from '@dltech/atlas-commands'

import { goal, goalArgs, goalFromText } from '../commands'

describe('the goal command text', () => {
  it('shows the goal for an empty argument', () => {
    expect(goalFromText('')).toEqual({ ok: true, args: { action: 'show' } })
    expect(goalFromText('   ')).toEqual({ ok: true, args: { action: 'show' } })
  })

  it('clears the goal for the word clear', () => {
    expect(goalFromText('clear')).toEqual({ ok: true, args: { action: 'clear' } })
    expect(goalFromText('  clear  ')).toEqual({ ok: true, args: { action: 'clear' } })
  })

  it('sets the goal for any other text, trimmed', () => {
    expect(goalFromText('  ship goal mode  ')).toEqual({
      ok: true,
      args: { action: 'set', text: 'ship goal mode' },
    })
  })

  it('parses every arg the text produces', () => {
    for (const argumentText of ['', 'clear', 'ship goal mode']) {
      const parsed = goalFromText(argumentText)
      expect(parsed.ok).toBe(true)
      if (!parsed.ok) continue
      expect(goalArgs.safeParse(parsed.args).success).toBe(true)
    }
  })
})

describe('the goal command spec', () => {
  it('runs in the host and is listed', () => {
    expect(goal.spec.name).toBe('goal')
    expect(goal.spec.group).toBe(ECommandGroup.Session)
    expect(goal.spec.runsIn).toBe(ECommandRunsIn.Host)
    expect(goal.spec.argumentHint).toBe('[text | clear]')
    expect(goal.spec.listed).toBeUndefined()
    expect(goal.inboxKind).toBe('command:goal')
  })
})
