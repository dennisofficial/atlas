import { describe, expect, it } from 'bun:test'

import { MAX_INLINE_BYTES } from '../../images/limits'
import { mediaRefSchema } from '../media-ref'
import { ref } from './media-ref-fixture'

describe('mediaRefSchema', () => {
  it('accepts a well-formed reference', () => {
    expect(mediaRefSchema.parse(ref)).toEqual(ref)
  })

  it('accepts any hash string, because a redactor may rewrite it', () => {
    expect(mediaRefSchema.safeParse({ ...ref, hash: 'a'.repeat(63) }).success).toBe(true)
    expect(mediaRefSchema.safeParse({ ...ref, hash: 'A'.repeat(64) }).success).toBe(true)
  })

  it.each([
    ['an unsupported media type', { mediaType: 'image/bmp' }],
    ['a zero size', { size: 0 }],
    ['a size past the inline ceiling', { size: MAX_INLINE_BYTES + 1 }],
    ['a fractional width', { width: 1.5 }],
    ['a zero height', { height: 0 }],
  ])('rejects %s', (_, override) => {
    expect(mediaRefSchema.safeParse({ ...ref, ...override }).success).toBe(false)
  })

  it('rejects unknown keys, so a signed URL can never ride along', () => {
    expect(mediaRefSchema.safeParse({ ...ref, url: 'https://x' }).success).toBe(false)
  })
})
