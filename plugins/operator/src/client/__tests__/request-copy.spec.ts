import { describe, expect, it } from 'bun:test'

import { answerLengthErrorOf, answerRefusalOf, settledRequestTitleOf } from '../request-copy'

describe('settledRequestTitleOf', () => {
  it('names each settled state the way web does', () => {
    expect(settledRequestTitleOf('delivered')).toBe('The operator answered')
    expect(settledRequestTitleOf('cancelled')).toBe('The operator cancelled the request')
    expect(settledRequestTitleOf('abandoned')).toBe('The session stopped waiting for your answer')
    expect(settledRequestTitleOf('expired')).toBe('The request expired')
    expect(settledRequestTitleOf('failed')).toBe("Could not deliver the operator's value")
  })
})

describe('answerRefusalOf', () => {
  it('says the host was unreachable when the failure carried no status', () => {
    expect(answerRefusalOf({ status: undefined })).toBe('the agent host could not be reached')
    expect(answerRefusalOf({ status: undefined, reason: 'Failed to fetch' })).toBe(
      'the agent host could not be reached',
    )
  })

  it('names a refused sign-in and an unknown session without echoing a wire code', () => {
    expect(answerRefusalOf({ status: 401 })).toBe('this session is not signed in')
    expect(answerRefusalOf({ status: 404 })).toBe('this session is unknown to the agent host (404)')
  })

  it('falls back to the status for every other refusal', () => {
    expect(answerRefusalOf({ status: 409 })).toBe('the agent host refused the answer (409)')
  })

  it('shows the reason the host gave instead of the status default', () => {
    expect(answerRefusalOf({ status: 409, reason: 'the request was already answered' })).toBe(
      'the request was already answered',
    )
    expect(answerRefusalOf({ status: 404, reason: 'the call is no longer pending' })).toBe(
      'the call is no longer pending',
    )
    expect(
      answerRefusalOf({ status: 403, reason: 'this session belongs to another operator' }),
    ).toBe('this session belongs to another operator')
  })

  it('keeps the mapped session copy when the host only named a machine code', () => {
    expect(answerRefusalOf({ status: 404, reason: 'session' })).toBe(
      'this session is unknown to the agent host (404)',
    )
  })

  it('takes the first usable message of a validation list', () => {
    expect(answerRefusalOf({ status: 400, reason: ['value is too long', 'second'] })).toBe(
      'value is too long',
    )
    expect(answerRefusalOf({ status: 400, reason: ['', '  ', 'the answer is empty'] })).toBe(
      'the answer is empty',
    )
  })

  it('looks inside a list that arrives inside another list', () => {
    expect(answerRefusalOf({ status: 400, reason: [['value is too long'], 'second'] })).toBe(
      'value is too long',
    )
    expect(answerRefusalOf({ status: 400, reason: [[''], 'the answer is empty'] })).toBe(
      'the answer is empty',
    )
  })

  it('ignores a blank or serialized reason and falls back to the status default', () => {
    expect(answerRefusalOf({ status: 400, reason: '   ' })).toBe(
      'the agent host refused the answer (400)',
    )
    expect(answerRefusalOf({ status: 400, reason: '{"statusCode":400,"message":"bad"}' })).toBe(
      'the agent host refused the answer (400)',
    )
    expect(answerRefusalOf({ status: 400, reason: '[{"code":"too_big","maximum":65536}]' })).toBe(
      'the agent host refused the answer (400)',
    )
    expect(answerRefusalOf({ status: 401, reason: [''] })).toBe('this session is not signed in')
  })
})

describe('answerLengthErrorOf', () => {
  it('accepts an answer at or below the limit', () => {
    expect(answerLengthErrorOf({ length: 0, limit: 65_536 })).toBeUndefined()
    expect(answerLengthErrorOf({ length: 65_535, limit: 65_536 })).toBeUndefined()
    expect(answerLengthErrorOf({ length: 65_536, limit: 65_536 })).toBeUndefined()
  })

  it('names the actual length, the limit and the correction once over it', () => {
    expect(answerLengthErrorOf({ length: 65_537, limit: 65_536 })).toBe(
      'Your answer is 65,537 characters. The limit is 65,536. Shorten the answer and try again.',
    )
  })

  it('groups digits the same way on every machine', () => {
    expect(answerLengthErrorOf({ length: 1_234_567, limit: 65_536 })).toBe(
      'Your answer is 1,234,567 characters. The limit is 65,536. Shorten the answer and try again.',
    )
  })
})
