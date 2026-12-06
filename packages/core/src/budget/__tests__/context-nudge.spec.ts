import { describe, expect, it } from 'bun:test'

import { log } from '../../assembly/__tests__/log-fixture'
import type { EventDraft } from '../../events/body'
import { CONTEXT_NUDGE_LIFETIME_STEPS, contextNudgeSince, contextNudgeText } from '../context-nudge'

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
  it('names the size and the hard threshold', () => {
    expect(contextNudgeText({ contextTokens: 312_400, rotateAtTokens: 500_000 })).toBe(
      'Your context holds about 312k tokens. If the history so far is no longer needed in full, call rotate_context at a natural break, for example after finishing a sub-task: a handoff brief replaces your history and you go on from it. Pass instructions that name what the brief must keep. At 500k tokens the context rotates by itself.',
    )
  })

  it('leaves the threshold out when it is off', () => {
    expect(contextNudgeText({ contextTokens: 300_000, rotateAtTokens: 0 })).toBe(
      'Your context holds about 300k tokens. If the history so far is no longer needed in full, call rotate_context at a natural break, for example after finishing a sub-task: a handoff brief replaces your history and you go on from it. Pass instructions that name what the brief must keep.',
    )
  })
})
