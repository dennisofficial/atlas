import { describe, expect, it } from 'bun:test'

import { EReliefTrigger } from '../relief-decision'
import { rotationRefusedText } from '../rotation-refused'

describe('rotationRefusedText', () => {
  it('tells the agent its own request did not rotate, with the reason as a sentence', () => {
    const text = rotationRefusedText({
      trigger: EReliefTrigger.Self,
      reason: 'The handoff could not be written: overloaded',
    })

    expect(text).toBe(
      'Your rotate_context call did not rotate the context. The handoff could not be written: overloaded. Your history is unchanged. Go on with the current work.',
    )
  })

  it('names an automatic attempt and keeps a reason that already ends a sentence', () => {
    const text = rotationRefusedText({
      trigger: EReliefTrigger.Forced,
      reason: 'This thread has nothing since the last rotation.',
    })

    expect(text).toStartWith('Atlas tried to rotate the context because it is large')
    expect(text).toContain('This thread has nothing since the last rotation. Your history')
  })
})
