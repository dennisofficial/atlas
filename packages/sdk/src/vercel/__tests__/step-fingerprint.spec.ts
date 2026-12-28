import { expect, test } from 'bun:test'

import { storeFingerprintOf } from '../resume-store'

test('the default projection fingerprint is the one every stored snapshot already carries', () => {
  expect(storeFingerprintOf({})).toBe('0e3b538b89da9109')
  expect(storeFingerprintOf({ messagePer: 'turn' })).toBe('0e3b538b89da9109')
})

test('a step projection never shares a fingerprint with a turn projection', () => {
  expect(storeFingerprintOf({ messagePer: 'step' })).toBe('73578a3f55dbf5f5')
  expect(storeFingerprintOf({ messagePer: 'step' })).not.toBe(storeFingerprintOf({}))
})

test('the projection key still tells two consumers of one stream apart', () => {
  expect(storeFingerprintOf({ projectionKey: 'lotus' })).not.toBe(storeFingerprintOf({}))
  expect(storeFingerprintOf({ projectionKey: 'lotus' })).toBe(
    storeFingerprintOf({ projectionKey: 'lotus' }),
  )
})
