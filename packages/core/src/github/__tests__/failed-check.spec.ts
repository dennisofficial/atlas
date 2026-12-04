import { describe, expect, it } from 'bun:test'

import { clipCheckText, FAILED_CHECK_TEXT_LIMIT } from '../failed-check'

describe('clipCheckText', () => {
  it.each([
    [undefined, undefined],
    [null, undefined],
    ['', undefined],
    ['   \n ', undefined],
    ['  Build failed \n', 'Build failed'],
  ])('reads %p as %p', (text, clipped) => {
    expect(clipCheckText(text)).toBe(clipped)
  })

  it('keeps text of exactly the limit', () => {
    const text = 'x'.repeat(FAILED_CHECK_TEXT_LIMIT)
    expect(clipCheckText(text)).toBe(text)
  })

  it('clips text one past the limit to the limit, ending in an ellipsis', () => {
    expect(clipCheckText('x'.repeat(FAILED_CHECK_TEXT_LIMIT + 1))).toBe(
      `${'x'.repeat(FAILED_CHECK_TEXT_LIMIT - 1)}…`,
    )
  })

  it('measures the limit after trimming', () => {
    const text = 'x'.repeat(FAILED_CHECK_TEXT_LIMIT)
    expect(clipCheckText(`  ${text}  `)).toBe(text)
  })
})
