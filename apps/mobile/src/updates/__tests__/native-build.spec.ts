import { describe, expect, it } from 'bun:test'

import { isNativeBuildBehind } from '../native-build'

describe('isNativeBuildBehind', () => {
  it('compares build numbers as numbers', () => {
    expect(isNativeBuildBehind({ installed: '9', latest: '10' })).toBe(true)
    expect(isNativeBuildBehind({ installed: '44', latest: '44' })).toBe(false)
    expect(isNativeBuildBehind({ installed: '45', latest: '44' })).toBe(false)
  })

  it('compares dotted values segment by segment', () => {
    expect(isNativeBuildBehind({ installed: '1.2', latest: '1.10' })).toBe(true)
    expect(isNativeBuildBehind({ installed: '1.10', latest: '1.2' })).toBe(false)
    expect(isNativeBuildBehind({ installed: '1.2', latest: '1.2.1' })).toBe(true)
  })

  it('is false for missing or non-numeric values', () => {
    expect(isNativeBuildBehind({ installed: null, latest: '10' })).toBe(false)
    expect(isNativeBuildBehind({ installed: '9', latest: null })).toBe(false)
    expect(isNativeBuildBehind({ installed: '', latest: '10' })).toBe(false)
    expect(isNativeBuildBehind({ installed: '9', latest: 'abc' })).toBe(false)
  })
})
