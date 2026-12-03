import { describe, expect, it } from 'bun:test'
import {
  EMPTY_DATA_DRAFT,
  INVALID_DATA_DRAFT,
  OVERSIZE_DATA_DRAFT,
  formatDataValue,
  parseDataDraft,
} from '../data-value'

describe('formatDataValue', () => {
  it('prints a value as two-space indented JSON', () => {
    expect(formatDataValue({ name: 'atlas', tags: ['a', 1, null] })).toBe(
      '{\n  "name": "atlas",\n  "tags": [\n    "a",\n    1,\n    null\n  ]\n}',
    )
  })

  it('prints a scalar as itself', () => {
    expect(formatDataValue(42)).toBe('42')
    expect(formatDataValue(null)).toBe('null')
  })
})

describe('parseDataDraft', () => {
  it('accepts JSON text and gives the value back', () => {
    expect(parseDataDraft('{"a":1}')).toEqual({ ok: true, value: { a: 1 } })
    expect(parseDataDraft('42')).toEqual({ ok: true, value: 42 })
  })

  it('refuses empty text', () => {
    expect(parseDataDraft('')).toEqual({ ok: false, error: EMPTY_DATA_DRAFT })
    expect(parseDataDraft('  \n ')).toEqual({ ok: false, error: EMPTY_DATA_DRAFT })
  })

  it('refuses invalid JSON with a short message', () => {
    expect(parseDataDraft('{ nope')).toEqual({ ok: false, error: INVALID_DATA_DRAFT })
    expect(INVALID_DATA_DRAFT.length).toBeLessThan(40)
  })

  it('accepts text of exactly the byte limit', () => {
    const text = `"${'a'.repeat(1024 * 1024 - 2)}"`
    expect(new TextEncoder().encode(text).byteLength).toBe(1024 * 1024)
    expect(parseDataDraft(text).ok).toBe(true)
  })

  it('refuses text over the byte limit', () => {
    const text = `"${'a'.repeat(1024 * 1024)}"`
    expect(parseDataDraft(text)).toEqual({ ok: false, error: OVERSIZE_DATA_DRAFT })
  })

  it('measures the size in UTF-8 bytes', () => {
    const text = `"${'é'.repeat(600_000)}"`
    expect(text.length).toBeLessThan(1024 * 1024)
    expect(parseDataDraft(text)).toEqual({ ok: false, error: OVERSIZE_DATA_DRAFT })
  })
})
