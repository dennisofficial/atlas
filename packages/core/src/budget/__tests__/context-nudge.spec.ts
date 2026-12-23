import { describe, expect, it } from 'bun:test'

import { log } from '../../assembly/__tests__/log-fixture'
import type { EventDraft } from '../../events/body'
import {
  CONTEXT_NUDGE_LIFETIME_STEPS,
  contextNudgeDue,
  contextNudgeSince,
  contextNudgeText,
  contextReminderText,
} from '../context-nudge'

const contextNudge: EventDraft = {
  type: 'nudge',
  text: 'large context',
  lifetimeSteps: CONTEXT_NUDGE_LIFETIME_STEPS,
  contextTokens: 310_000,
}

const otherNudge: EventDraft = { type: 'nudge', text: 'something else', lifetimeSteps: 1 }

describe('contextNudgeSince', () => {
  it('is undefined before any nudge', () => {
    expect(contextNudgeSince(log([{ type: 'user-said', text: 'hi' }]))).toBeUndefined()
  })

  it('is the context nudge of this window', () => {
    expect(contextNudgeSince(log([contextNudge]))?.contextTokens).toBe(310_000)
  })

  it('ignores a nudge that is not about the context', () => {
    expect(contextNudgeSince(log([otherNudge]))).toBeUndefined()
  })

  it('is re-armed by a rotation', () => {
    expect(
      contextNudgeSince(log([contextNudge, { type: 'rotated', handoff: 'the brief' }])),
    ).toBeUndefined()
  })
})

describe('contextNudgeText', () => {
  it('names the size', () => {
    expect(contextNudgeText(312_400)).toContain('312k tokens')
  })

  it('asks to finish the current task before the rotation, not to stop for it', () => {
    const text = contextNudgeText(300_000)

    expect(text).toContain('Do not stop what you are doing')
    expect(text.indexOf('Finish the current task')).toBeLessThan(text.indexOf('rotate_context'))
    expect(text).toContain('its checks, logs and test results')
  })

  it('asks to rotate before the next task, also when the operator sends it later', () => {
    const text = contextNudgeText(300_000)

    expect(text).toContain('before you start the next task, call rotate_context')
    expect(text).toContain('a new request that does not build on the current work')
    expect(text).not.toContain('No action is needed')
  })

  it('lets an agent with no work left finish', () => {
    expect(contextNudgeText(300_000)).toContain('If no work remains, finish without rotating')
  })
})

describe('contextReminderText', () => {
  const text = contextReminderText({ contextTokens: 401_000, rotateAtTokens: 500_000 })

  it('names the size and the deadline', () => {
    expect(text).toContain('401k tokens')
    expect(text).toContain('At 500k tokens Atlas rotates it in the middle of your work')
  })

  it('still asks to finish first, and gives a long task a place to rotate', () => {
    expect(text.indexOf('Finish the current task')).toBeLessThan(text.indexOf('rotate_context'))
    expect(text).toContain('rotate at the end of its current step')
  })
})

describe('contextNudgeDue', () => {
  const tokens = { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 }
  const nudgedAt = (contextTokens: number): EventDraft => ({ ...contextNudge, contextTokens })
  const due = (args: { drafts?: EventDraft[]; used: number; rotateAtTokens?: number }) =>
    contextNudgeDue({
      events: log(args.drafts ?? []),
      used: args.used,
      tokens: { ...tokens, rotateAtTokens: args.rotateAtTokens ?? tokens.rotateAtTokens },
    })

  it('is nothing under the soft threshold', () => {
    expect(due({ used: 299_999 })).toBeUndefined()
  })

  it('is the nudge at the soft threshold, once', () => {
    expect(due({ used: 300_000 })).toEqual({
      contextTokens: 300_000,
      thresholdTokens: 300_000,
      text: contextNudgeText(300_000),
    })
    expect(due({ drafts: [nudgedAt(300_000)], used: 399_999 })).toBeUndefined()
  })

  it('is the reminder halfway to the hard threshold, once', () => {
    expect(due({ drafts: [nudgedAt(300_000)], used: 400_000 })).toEqual({
      contextTokens: 400_000,
      thresholdTokens: 400_000,
      text: contextReminderText({ contextTokens: 400_000, rotateAtTokens: 500_000 }),
    })
    expect(due({ drafts: [nudgedAt(300_000), nudgedAt(400_000)], used: 499_000 })).toBeUndefined()
  })

  it('goes straight to the reminder when the context jumps past both', () => {
    expect(due({ used: 450_000 })?.thresholdTokens).toBe(400_000)
    expect(due({ drafts: [nudgedAt(450_000)], used: 460_000 })).toBeUndefined()
  })

  it('has no reminder without a hard threshold', () => {
    expect(due({ used: 700_000, rotateAtTokens: 0 })?.thresholdTokens).toBe(300_000)
    expect(due({ drafts: [nudgedAt(300_000)], used: 700_000, rotateAtTokens: 0 })).toBeUndefined()
  })

  it('starts over after a rotation', () => {
    const drafts: EventDraft[] = [nudgedAt(400_000), { type: 'rotated', handoff: 'the brief' }]
    expect(due({ drafts, used: 310_000 })?.thresholdTokens).toBe(300_000)
  })
})
