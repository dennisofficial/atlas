import { describe, expect, test } from 'bun:test'
import { inputValueOf } from '../src/env-value'

const DATABASE = 'ATLAS_TEST_DATABASE_URL'
const REDIS = 'ATLAS_TEST_REDIS_URL'

describe('inputValueOf', () => {
  test.each([
    [
      DATABASE,
      'postgresql://u:p@127.0.0.1:32769/atlas_test',
      'postgresql://u:p@127.0.0.1/atlas_test',
    ],
    [DATABASE, 'postgresql://localhost:5432/t?ssl=0', 'postgresql://localhost/t?ssl=0'],
    [REDIS, 'redis://127.0.0.1:32770', 'redis://127.0.0.1'],
  ])('drops the loopback port of %s in %s', (name, value, expected) => {
    expect(inputValueOf({ name, value })).toBe(expected)
  })

  test.each([
    ['another variable', 'DATABASE_URL', 'postgresql://127.0.0.1:32769/t'],
    ['a remote service', DATABASE, 'postgresql://db.example.com:32769/t'],
    ['a host that only starts like loopback', DATABASE, 'postgresql://127.0.0.1.nip.io:32769/t'],
    ['a value that is no url', REDIS, '127.0.0.1:32769'],
  ])('keeps the port of %s', (_, name, value) => {
    expect(inputValueOf({ name, value })).toBe(value)
  })
})
