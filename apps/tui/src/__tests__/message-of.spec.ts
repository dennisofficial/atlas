import { describe, expect, test } from 'bun:test'

import { messageOf } from '../message-of'

describe('messageOf', () => {
  test('keeps an Error message exactly as thrown', () => {
    expect(messageOf(new TypeError('  the field is required\n retry  '))).toBe(
      '  the field is required\n retry  ',
    )
  })

  test('answers an empty string for an Error with no message', () => {
    expect(messageOf(new Error())).toBe('')
  })

  test('stringifies a thrown non-error', () => {
    expect(messageOf('offline')).toBe('offline')
    expect(messageOf(null)).toBe('null')
    expect(messageOf(undefined)).toBe('undefined')
    expect(messageOf(503)).toBe('503')
    expect(messageOf(Symbol('nope'))).toBe('Symbol(nope)')
    expect(messageOf({ message: 'offline' })).toBe('[object Object]')
  })
})
