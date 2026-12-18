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
  it('names the size', () => {
    expect(contextNudgeText(312_400)).toContain('312k tokens')
  })

  it('leaves out the hard threshold, so the agent feels no deadline', () => {
    const text = contextNudgeText(300_000)

    expect(text).not.toContain('rotates by itself')
    expect(text).not.toContain('500k')
  })

  it('stays informational: no tool name and no call to act now', () => {
    const text = contextNudgeText(300_000)

    expect(text).not.toContain('rotate_context')
    expect(text).not.toContain('call ')
    expect(text).toContain('No action is needed now')
    expect(text).toContain('finish without rotating')
  })

  it('asks to finish the work in flight before any rotation', () => {
    const text = contextNudgeText(300_000)

    expect(text).toContain('Keep working until all work in flight is finished')
    expect(text).toContain('any test results')
    expect(text).toContain('Rotate only between tasks')
  })
})
