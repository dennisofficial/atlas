import { describe, expect, test } from 'bun:test'

import { followsTranscript, isAtScrollEnd } from '../dictation-follow'

const metrics = ({
  offset,
  viewport,
  content,
}: {
  offset: number
  viewport: number
  content: number
}) => ({
  contentOffset: { y: offset },
  layoutMeasurement: { height: viewport },
  contentSize: { height: content },
})

describe('isAtScrollEnd', () => {
  test('is true when the field shows the last line', () => {
    expect(isAtScrollEnd(metrics({ offset: 340, viewport: 160, content: 500 }))).toBe(true)
  })

  test('is true within one line of the end', () => {
    expect(isAtScrollEnd(metrics({ offset: 320, viewport: 160, content: 500 }))).toBe(true)
  })

  test('is false when the operator scrolled up to read', () => {
    expect(isAtScrollEnd(metrics({ offset: 100, viewport: 160, content: 500 }))).toBe(false)
  })

  test('is true when the text fits the field', () => {
    expect(isAtScrollEnd(metrics({ offset: 0, viewport: 80, content: 80 }))).toBe(true)
  })
})

describe('followsTranscript', () => {
  test('follows new words at the end of the draft', () => {
    expect(followsTranscript({ following: true, after: '' })).toBe(true)
  })

  test('stops following after the operator scrolls away', () => {
    expect(followsTranscript({ following: false, after: '' })).toBe(false)
  })

  test('does not jump to the end when words go into the middle of the draft', () => {
    expect(followsTranscript({ following: true, after: ' rest of the draft' })).toBe(false)
  })
})
