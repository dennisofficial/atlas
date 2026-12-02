import { describe, expect, it } from 'bun:test'

import { latestStepReadingOf, projectedRequestTokens } from '../projected-request'
import { log } from '../../assembly/__tests__/log-fixture'
import { toCallId } from '../../events/ids'

describe('projectedRequestTokens', () => {
  it('is null when the thread has no reading', () => {
    expect(projectedRequestTokens({ reading: undefined, nextRequestChars: 900 })).toBeNull()
  })

  it('scales the next request by the ratio of the last reading', () => {
    expect(
      projectedRequestTokens({
        reading: { inputTokens: 90, outputTokens: 5, requestChars: 1_800 },
        nextRequestChars: 3_600,
      }),
    ).toBe(180)
  })

  it('rounds up to a whole token', () => {
    expect(
      projectedRequestTokens({
        reading: { inputTokens: 1, outputTokens: 0, requestChars: 3 },
        nextRequestChars: 5,
      }),
    ).toBe(2)
  })

  it('falls back to the measured total when the reading has no request size', () => {
    expect(
      projectedRequestTokens({
        reading: { inputTokens: 90, outputTokens: 5 },
        nextRequestChars: 3_600,
      }),
    ).toBe(95)
  })
})

describe('latestStepReadingOf', () => {
  const events = log([
    { type: 'user-said', text: 'one' },
    {
      type: 'assistant-said',
      parts: [{ type: 'text', text: 'first' }],
      usage: { inputTokens: 10, outputTokens: 1, requestChars: 40 },
    },
    {
      type: 'tool-called',
      callId: toCallId('call-1'),
      name: 'probe',
      input: {},
      ordinal: 0,
      usage: { inputTokens: 20, outputTokens: 2, requestChars: 80 },
    },
  ])

  it('returns the last reading in the whole thread', () => {
    expect(latestStepReadingOf(events)?.inputTokens).toBe(20)
  })

  it('is undefined when no step was measured', () => {
    expect(latestStepReadingOf(log([{ type: 'user-said', text: 'hi' }]))).toBeUndefined()
  })
})
