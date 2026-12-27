import { describe, expect, it } from 'bun:test'

import { log } from '../../assembly/__tests__/log-fixture'
import type { EventDraft } from '../../events/body'
import { EContextThreadKind } from '../context-thread-kind'
import {
  CONTEXT_NUDGE_LIFETIME_STEPS,
  contextNudgeDue,
  contextNudgeSince,
  contextLastReminderText,
  contextNudgeText,
  contextReminderText,
  subAgentNudgeText,
  subAgentReminderText,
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

  it('asks to deliver the whole request before the rotation', () => {
    const text = contextNudgeText(300_000)

    expect(text).toContain('do not rotate now')
    expect(text.indexOf('whole current request is delivered')).toBeLessThan(
      text.indexOf('rotate_context'),
    )
    expect(text).toContain('rotate_context only after that, when you start a different request')
  })

  it('counts task-list items, waits and follow-ups as the current request', () => {
    const text = contextNudgeText(300_000)

    expect(text).toContain('A completed task-list item')
    expect(text).toContain('a wait for CI or a sub-agent')
    expect(text).toContain('a follow-up, correction or approval from the operator')
    expect(text).toContain('part of the current request')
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

describe('contextLastReminderText', () => {
  const text = contextLastReminderText({ contextTokens: 451_000, rotateAtTokens: 500_000 })

  it('names the size and the deadline, and refuses to leave it to Atlas', () => {
    expect(text).toContain('451k tokens')
    expect(text).toContain('At 500k tokens Atlas rotates it in the middle of your work')
    expect(text).toContain('Do not leave it to that rotation')
  })

  it('asks for the rotation after the current step, even inside a request', () => {
    expect(text).toContain('Rotate now, even in the middle of a request')
    expect(text.indexOf('Finish only the step you are on')).toBeLessThan(
      text.indexOf('rotate_context'),
    )
    expect(text).not.toContain('Finish the current task')
  })

  it('counts a wait as work that remains, and lets a finished agent stop', () => {
    expect(text).toContain('A wait for CI or a sub-agent counts as work that remains')
    expect(text).toContain('If no work remains, finish without rotating')
  })
})

describe('subAgentNudgeText', () => {
  const text = subAgentNudgeText(312_400)

  it('puts the rotation inside the brief, not after it', () => {
    expect(text).toContain('312k tokens')
    expect(text).toContain('Your whole brief is one request')
    expect(text).toContain('rotate inside the brief')
    expect(text).not.toContain('do not rotate now')
    expect(text).not.toContain('when you start a different request')
  })

  it('asks to finish the current piece first', () => {
    expect(text.indexOf('Finish the piece you are on now')).toBeLessThan(
      text.indexOf('rotate_context'),
    )
    expect(text).toContain('before you start the next piece')
  })

  it('asks to save the brief, which does not survive the rotation', () => {
    expect(text).toContain("Your parent's brief leaves with your history")
    expect(text).toContain('$ATLAS_CONTEXT_DIR')
  })

  it('lets a sub-agent that is nearly done finish', () => {
    expect(text).toContain('If only the final checks and your report remain, finish')
  })
})

describe('subAgentReminderText', () => {
  const text = subAgentReminderText({ contextTokens: 401_000, rotateAtTokens: 500_000 })

  it('names the deadline and stops the next piece', () => {
    expect(text).toContain('401k tokens')
    expect(text).toContain('At 500k tokens Atlas rotates it in the middle of your work')
    expect(text).toContain('Do not start another piece of the brief')
    expect(text).toContain('$ATLAS_CONTEXT_DIR')
  })
})

describe('contextNudgeDue', () => {
  const tokens = { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 }
  const nudgedAt = (contextTokens: number): EventDraft => ({ ...contextNudge, contextTokens })
  const due = (args: {
    drafts?: EventDraft[]
    used: number
    rotateAtTokens?: number
    threadKind?: EContextThreadKind
  }) =>
    contextNudgeDue({
      events: log(args.drafts ?? []),
      used: args.used,
      tokens: { ...tokens, rotateAtTokens: args.rotateAtTokens ?? tokens.rotateAtTokens },
      threadKind: args.threadKind ?? EContextThreadKind.TopLevel,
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
    expect(due({ drafts: [nudgedAt(300_000), nudgedAt(400_000)], used: 449_999 })).toBeUndefined()
  })

  it('is the last reminder halfway from the reminder to the hard threshold, once', () => {
    const reminded = [nudgedAt(300_000), nudgedAt(400_000)]
    expect(due({ drafts: reminded, used: 450_000 })).toEqual({
      contextTokens: 450_000,
      thresholdTokens: 450_000,
      text: contextLastReminderText({ contextTokens: 450_000, rotateAtTokens: 500_000 }),
    })
    expect(due({ drafts: [...reminded, nudgedAt(450_000)], used: 499_000 })).toBeUndefined()
  })

  it('sends only the latest notice when the context jumps past several', () => {
    expect(due({ used: 420_000 })?.thresholdTokens).toBe(400_000)
    expect(due({ used: 470_000 })?.thresholdTokens).toBe(450_000)
    expect(due({ drafts: [nudgedAt(470_000)], used: 480_000 })).toBeUndefined()
  })

  it('gives a sub-agent no last reminder', () => {
    const threadKind = EContextThreadKind.SubAgent
    const drafts = [nudgedAt(300_000), nudgedAt(400_000)]
    expect(due({ drafts, used: 499_000, threadKind })).toBeUndefined()
    expect(due({ used: 470_000, threadKind })?.thresholdTokens).toBe(400_000)
  })

  it('has no reminder without a hard threshold', () => {
    expect(due({ used: 700_000, rotateAtTokens: 0 })?.thresholdTokens).toBe(300_000)
    expect(due({ drafts: [nudgedAt(300_000)], used: 700_000, rotateAtTokens: 0 })).toBeUndefined()
  })

  it('gives a sub-agent its own nudge and reminder', () => {
    const threadKind = EContextThreadKind.SubAgent
    expect(due({ used: 300_000, threadKind })?.text).toBe(subAgentNudgeText(300_000))
    expect(due({ drafts: [nudgedAt(300_000)], used: 400_000, threadKind })?.text).toBe(
      subAgentReminderText({ contextTokens: 400_000, rotateAtTokens: 500_000 }),
    )
  })

  it('gives every session thread the request-based nudge', () => {
    for (const threadKind of [
      EContextThreadKind.TopLevel,
      EContextThreadKind.Teammate,
      EContextThreadKind.Spawned,
      EContextThreadKind.Routine,
    ]) {
      expect(due({ used: 300_000, threadKind })?.text).toBe(contextNudgeText(300_000))
    }
  })

  it('starts over after a rotation', () => {
    const drafts: EventDraft[] = [nudgedAt(400_000), { type: 'rotated', handoff: 'the brief' }]
    expect(due({ drafts, used: 310_000 })?.thresholdTokens).toBe(300_000)
  })
})
