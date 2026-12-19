import { describe, expect, test } from 'bun:test'

import { redactSecrets } from '../redact'
import { redactStreamOf, safeSplit } from '../redact-stream'

import { redact } from './redact-egress-fixture'

describe('the stream redactor', () => {
  test('releases a complete token and holds a trailing partial one', () => {
    const stream = redactStreamOf(redact)
    expect(stream.push({ key: 'k', kind: 'text', text: 'the key is corr' })).toBe('the key is ')
    expect(stream.push({ key: 'k', kind: 'text', text: 'ect-horse-battery-staple-42!' })).toBe(
      '[redacted]!',
    )
    expect(stream.flush('k')).toBe('')
  })

  test('holds a bearer keyword until its token is complete', () => {
    expect(safeSplit('Authorization: Bearer ghp_')).toBe('Authorization: '.length)
    const stream = redactStreamOf(redactSecrets())
    expect(stream.push({ key: 'k', kind: 'text', text: 'Authorization: Bearer abc' })).toBe(
      'Authorization: ',
    )
    expect(stream.push({ key: 'k', kind: 'text', text: 'defghijklmnopqrstuvwxyz end' })).toBe(
      'Bearer [redacted] ',
    )
    expect(stream.flush('k')).toBe('end')
  })
})
