import { describe, expect, it } from 'bun:test'

import { EPublisher, publisherOf } from '../publisher'

describe('publisherOf', () => {
  it('reads the stored values', () => {
    expect(publisherOf('atlas-bot')).toBe(EPublisher.AtlasBot)
    expect(publisherOf('operator')).toBe(EPublisher.Operator)
  })

  it('treats a missing or unknown value as the operator', () => {
    expect(publisherOf(undefined)).toBe(EPublisher.Operator)
    expect(publisherOf(null)).toBe(EPublisher.Operator)
    expect(publisherOf('somebody-else')).toBe(EPublisher.Operator)
  })
})
