import { describe, expect, it } from 'bun:test'

import {
  SKILL_TEXT_BYTE_LIMIT,
  SKILL_TEXT_LINE_CHARS,
  SKILL_TEXT_LINE_LIMIT,
  skillTextWindowOf,
} from '../text-window'

const numbered = (count: number): string =>
  Array.from({ length: count }, (_one, index) => `line ${index + 1}`).join('\n')

describe('skillTextWindowOf', () => {
  it('returns a short file whole', () => {
    const window = skillTextWindowOf({ text: 'one\ntwo\nthree' })
    expect(window.text).toBe('one\ntwo\nthree')
    expect(window.truncated).toBe(false)
    expect(window.totalLines).toBe(3)
    expect(window.nextLine).toBe(4)
    expect(window.pastEnd).toBe(false)
  })

  it('starts at the offset and stops after the limit', () => {
    const window = skillTextWindowOf({ text: numbered(10), offset: 3, limit: 2 })
    expect(window.text).toBe('line 3\nline 4')
    expect(window.nextLine).toBe(5)
    expect(window.truncated).toBe(true)
  })

  it('stops at the default line limit', () => {
    const window = skillTextWindowOf({ text: numbered(SKILL_TEXT_LINE_LIMIT + 5) })
    expect(window.text.split('\n')).toHaveLength(SKILL_TEXT_LINE_LIMIT)
    expect(window.truncated).toBe(true)
    expect(window.nextLine).toBe(SKILL_TEXT_LINE_LIMIT + 1)
  })

  it('clamps an explicit limit to the line ceiling', () => {
    const window = skillTextWindowOf({
      text: numbered(SKILL_TEXT_LINE_LIMIT + 5),
      limit: SKILL_TEXT_LINE_LIMIT + 50,
    })
    expect(window.text.split('\n')).toHaveLength(SKILL_TEXT_LINE_LIMIT)
    expect(window.truncated).toBe(true)
    expect(window.nextLine).toBe(SKILL_TEXT_LINE_LIMIT + 1)
  })

  it('stops at the byte limit and counts the lines it clipped', () => {
    const long = 'x'.repeat(SKILL_TEXT_LINE_CHARS + 10)
    const window = skillTextWindowOf({
      text: Array.from({ length: 400 }, () => long).join('\n'),
    })
    expect(window.clippedLines).toBeGreaterThan(0)
    expect(window.truncated).toBe(true)
    expect(Buffer.byteLength(window.text, 'utf8')).toBeLessThanOrEqual(SKILL_TEXT_BYTE_LIMIT)

    const many = skillTextWindowOf({
      text: Array.from({ length: 1_000 }, () => 'y'.repeat(500)).join('\n'),
    })
    expect(many.truncated).toBe(true)
    expect(Buffer.byteLength(many.text, 'utf8')).toBeLessThanOrEqual(SKILL_TEXT_BYTE_LIMIT)
  })

  it('answers a past-end offset without text', () => {
    const window = skillTextWindowOf({ text: numbered(3), offset: 9 })
    expect(window.text).toBe('')
    expect(window.pastEnd).toBe(true)
    expect(window.totalLines).toBe(3)
  })

  it('drops a trailing carriage return', () => {
    expect(skillTextWindowOf({ text: 'one\r\ntwo\r\n' }).text).toBe('one\ntwo')
  })
})
