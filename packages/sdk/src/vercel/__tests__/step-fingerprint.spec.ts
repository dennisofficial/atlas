import { expect, test } from 'bun:test'

import { storeFingerprintOf } from '../resume-store'

test('the default projection fingerprint is the one every stored snapshot already carries', () => {
  expect(storeFingerprintOf({})).toBe('50b930deaa090fcc')
  expect(storeFingerprintOf({ messagePer: 'turn' })).toBe('50b930deaa090fcc')
})

test('a step projection never shares a fingerprint with a turn projection', () => {
  expect(storeFingerprintOf({ messagePer: 'step' })).toBe('229ce5ba9164a2f0')
  expect(storeFingerprintOf({ messagePer: 'step' })).not.toBe(storeFingerprintOf({}))
})

test('the projection key still tells two consumers of one stream apart', () => {
  expect(storeFingerprintOf({ projectionKey: 'lotus' })).not.toBe(storeFingerprintOf({}))
  expect(storeFingerprintOf({ projectionKey: 'lotus' })).toBe(
    storeFingerprintOf({ projectionKey: 'lotus' }),
  )
})
