import { describe, expect, it } from 'bun:test'

import { ECallFailure } from '@dltech/atlas-protocol'

import { shellWriteRefusalOf } from '../write'

describe('shellWriteRefusalOf', () => {
  it('says a shell that is no longer running has ended', () => {
    const refusal = shellWriteRefusalOf({ shellId: 's-1', running: undefined })

    expect(refusal?.failure.code).toBe(ECallFailure.InvalidInput)
    expect(refusal?.message).toBe('shell s-1 has ended')
  })

  it('says a running shell without stdin was not launched with input', () => {
    const refusal = shellWriteRefusalOf({
      shellId: 's-1',
      running: { acceptsInput: false, inputEnded: false },
    })

    expect(refusal?.message).toBe('shell s-1 was not launched with input')
  })

  it('says a running shell whose input was closed has its input ended', () => {
    const refusal = shellWriteRefusalOf({
      shellId: 's-1',
      running: { acceptsInput: true, inputEnded: true },
    })

    expect(refusal?.message).toBe('shell s-1 input is already ended')
  })

  it('lets a write through to a running shell that takes input', () => {
    expect(
      shellWriteRefusalOf({ shellId: 's-1', running: { acceptsInput: true, inputEnded: false } }),
    ).toBeNull()
  })
})
