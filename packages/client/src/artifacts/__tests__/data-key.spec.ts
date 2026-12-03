import { describe, expect, it } from 'bun:test'
import { EMPTY_DATA_KEY, LONG_DATA_KEY, PADDED_DATA_KEY, validDataKey } from '../data-key'

describe('validDataKey', () => {
  it('accepts a plain key', () => {
    expect(validDataKey('model')).toBeNull()
    expect(validDataKey('a key with spaces')).toBeNull()
  })

  it('refuses an empty or blank key', () => {
    expect(validDataKey('')).toBe(EMPTY_DATA_KEY)
    expect(validDataKey('   ')).toBe(EMPTY_DATA_KEY)
  })

  it('refuses a key over the character limit', () => {
    expect(validDataKey('a'.repeat(200))).toBeNull()
    expect(validDataKey('a'.repeat(201))).toBe(LONG_DATA_KEY)
    expect(LONG_DATA_KEY).toContain('200')
  })

  it('refuses a key with whitespace at either end', () => {
    expect(validDataKey(' model')).toBe(PADDED_DATA_KEY)
    expect(validDataKey('model ')).toBe(PADDED_DATA_KEY)
  })
})
