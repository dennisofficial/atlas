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
    const text = contextNudgeText({ contextTokens: 312_400, rotateAtTokens: 500_000 })
    expect(text).toContain('312k tokens')
    expect(text).toContain('At 500k tokens the context rotates by itself.')
  })

  it('leaves the threshold out when it is off', () => {
    const text = contextNudgeText({ contextTokens: 300_000, rotateAtTokens: 0 })
    expect(text).toContain('300k tokens')
    expect(text).not.toContain('rotates by itself')
  })

  it('stays informational: no tool name and no call to act now', () => {
    const text = contextNudgeText({ contextTokens: 300_000, rotateAtTokens: 500_000 })

    expect(text).not.toContain('rotate_context')
    expect(text).not.toContain('call ')
    expect(text).toContain('No action is needed now')
    expect(text).toContain('Answer the current question')
    expect(text).toContain('checking any test results')
    expect(text).toContain('finish without rotating')
  })
})
