import { describe, expect, it } from 'bun:test'

import { messageOfFailure } from '../message-of'

describe('messageOfFailure', () => {
  it('shows the message of an error', () => {
    expect(messageOfFailure(new Error('git is unavailable'))).toBe('git is unavailable')
  })

  it('falls back for an empty message or a value that is not an error', () => {
    expect(messageOfFailure(new Error(''))).toBe('Request failed')
    expect(messageOfFailure('boom')).toBe('Request failed')
  })
})
