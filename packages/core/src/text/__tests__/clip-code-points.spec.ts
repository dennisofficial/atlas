import { describe, expect, it } from 'bun:test'

import { clipCodePoints } from '../clip-code-points'

describe('clipCodePoints', () => {
  it('keeps text at or under the limit as it is', () => {
    expect(clipCodePoints({ text: 'abcde', limit: 5 })).toBe('abcde')
    expect(clipCodePoints({ text: 'abc', limit: 5 })).toBe('abc')
  })

  it('cuts longer text so the ellipsis lands on the limit', () => {
    expect(clipCodePoints({ text: 'abcdef', limit: 5 })).toBe('abcd…')
  })

  it('counts a character outside the basic plane as one and never splits it', () => {
    expect(clipCodePoints({ text: '😀😀😀', limit: 3 })).toBe('😀😀😀')
    expect(clipCodePoints({ text: '😀😀😀😀', limit: 3 })).toBe('😀😀…')
  })

  it('leaves only the ellipsis at a limit of one', () => {
    expect(clipCodePoints({ text: 'ab', limit: 1 })).toBe('…')
    expect(clipCodePoints({ text: 'a', limit: 1 })).toBe('a')
  })

  it('returns nothing when there is no room', () => {
    expect(clipCodePoints({ text: 'abc', limit: 0 })).toBe('')
    expect(clipCodePoints({ text: 'abc', limit: -2 })).toBe('')
  })

  it('leaves empty text empty', () => {
    expect(clipCodePoints({ text: '', limit: 5 })).toBe('')
  })
})
