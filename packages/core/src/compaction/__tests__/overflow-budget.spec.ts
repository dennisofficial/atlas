import { describe, expect, it } from 'bun:test'

import {
  TRANSCRIPT_CHARS_PER_TOKEN_FLOOR,
  TRANSCRIPT_OVERFLOW_ATTEMPTS,
  measuredTokensOf,
  measuredWindowTokensOf,
  nextCharsPerToken,
} from '../overflow-budget'
import { transcriptReserveCharsOf } from '../fit-transcript'

const OVERFLOW_MESSAGE = (got: number): string =>
  [
    'AI_APICallError: litellm.ContextWindowExceededError: litellm.BadRequestError: litellm._pre_call_checks: Context Window exceeded for given call. No models have context window large enough for this call.',
    `Model=azure/gpt-4o-mini, Max Input Tokens=128000, Got=${got}`,
    "LiteLLM: model group 'gpt-4o-mini' failed with the error above and no fallback was found.",
  ].join('\n')

describe('measuredTokensOf', () => {
  it('reads the measured input tokens from the gateway error', () => {
    expect(measuredTokensOf(OVERFLOW_MESSAGE(179_356))).toBe(179_356)
  })

  it('answers nothing when the error states no count', () => {
    expect(measuredTokensOf('ContextWindowExceededError')).toBeUndefined()
    expect(measuredTokensOf('Got=0')).toBeUndefined()
  })
})

describe('measuredWindowTokensOf', () => {
  it('reads the model window from the gateway error', () => {
    expect(measuredWindowTokensOf(OVERFLOW_MESSAGE(179_356))).toBe(128_000)
  })
})

describe('nextCharsPerToken', () => {
  it('computes the real characters per token from the measured count and keeps a margin', () => {
    const next = nextCharsPerToken({
      attempt: 1,
      charsPerToken: 3,
      requestChars: 358_712,
      message: OVERFLOW_MESSAGE(179_356),
    })

    expect(next).toBeCloseTo(1.7, 1)
    expect(next).toBeLessThan(2)
  })

  it('halves the budget when the error states no count', () => {
    expect(
      nextCharsPerToken({
        attempt: 1,
        charsPerToken: 3,
        requestChars: 358_712,
        message: 'AI_APICallError: the request failed',
      }),
    ).toBe(1.5)
  })

  it('halves the budget when the measured count implies a bigger one than the attempt used', () => {
    expect(
      nextCharsPerToken({
        attempt: 1,
        charsPerToken: 1.5,
        requestChars: 3_000,
        message: OVERFLOW_MESSAGE(1_000),
      }),
    ).toBe(0.75)
  })

  it('stops after the attempt limit', () => {
    const args = {
      charsPerToken: 3,
      requestChars: 358_712,
      message: OVERFLOW_MESSAGE(179_356),
    }

    expect(nextCharsPerToken({ ...args, attempt: TRANSCRIPT_OVERFLOW_ATTEMPTS - 1 })).toBeDefined()
    expect(nextCharsPerToken({ ...args, attempt: TRANSCRIPT_OVERFLOW_ATTEMPTS })).toBeUndefined()
  })

  it('never drops below the floor', () => {
    expect(
      nextCharsPerToken({
        attempt: 1,
        charsPerToken: 1,
        requestChars: 100,
        message: OVERFLOW_MESSAGE(1_000_000),
      }),
    ).toBe(TRANSCRIPT_CHARS_PER_TOKEN_FLOOR)
  })
})

describe('transcriptReserveCharsOf with a measured ratio', () => {
  it('shrinks the character budget to the ratio the provider measured', () => {
    expect(transcriptReserveCharsOf({ windowTokens: 12_000, charsPerToken: 1.5 })).toBe(6_000)
  })

  it('takes the carried characters off the smaller budget', () => {
    expect(
      transcriptReserveCharsOf({ windowTokens: 12_000, carriedChars: 1_000, charsPerToken: 1.5 }),
    ).toBe(5_000)
  })
})
