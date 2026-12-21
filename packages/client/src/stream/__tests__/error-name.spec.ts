import { describe, expect, it } from 'bun:test'

import { errorNameOf } from '../error-name'

const expoSqliteError = (message: string): Error =>
  Object.assign(new Error(message), { code: 'ERR_INTERNAL_SQLITE_ERROR' })

describe('errorNameOf', () => {
  it('names the expo code and the SQLite result code of an expo-sqlite rejection', () => {
    const error = expoSqliteError(
      "Calling the 'runAsync' function has failed\n→ Caused by: Error code 13: database or disk is full",
    )

    expect(errorNameOf(error)).toBe('ERR_INTERNAL_SQLITE_ERROR:13')
  })

  it('names the expo code alone when the message carries no SQLite result code', () => {
    expect(errorNameOf(expoSqliteError('Access to closed resource'))).toBe(
      'ERR_INTERNAL_SQLITE_ERROR',
    )
  })

  it('keeps the name of a DOMException, whose code is a number', () => {
    const error = new DOMException('the quota was exceeded', 'QuotaExceededError')

    expect(errorNameOf(error)).toBe('QuotaExceededError')
  })

  it('keeps the name of an error without a code', () => {
    expect(errorNameOf(new Error('Error code 5: database is locked'))).toBe('Error')
  })

  it('caps the result at 64 characters', () => {
    const error = Object.assign(new Error('Error code 13: full'), { code: 'E'.repeat(80) })

    expect(errorNameOf(error)).toBe('E'.repeat(64))
  })

  it('answers unknown for a value that is not an object', () => {
    expect(errorNameOf('boom')).toBe('unknown')
  })
})
