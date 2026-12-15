import { describe, expect, test } from 'bun:test'
import {
  MAX_MESSAGE_UPLOADS,
  multipartPartSize,
  SINGLE_PUT_BYTES,
  usesMultipartUpload,
} from '../limits'
import { uploadPathOf } from '../paths'

const MIB = 1024 * 1024

describe('uploadPathOf', () => {
  test('joins the uploads dir, id and name', () => {
    expect(uploadPathOf({ fileId: 'abc', name: 'a.txt' })).toBe('uploads/abc/a.txt')
  })
})

describe('limits', () => {
  test('are the agreed values', () => {
    expect(SINGLE_PUT_BYTES).toBe(104857600)
    expect(MAX_MESSAGE_UPLOADS).toBe(20)
  })
})

describe('usesMultipartUpload', () => {
  test('keeps a single put at or below the upload cap', () => {
    expect(usesMultipartUpload(0)).toBe(false)
    expect(usesMultipartUpload(SINGLE_PUT_BYTES)).toBe(false)
  })

  test('switches to multipart above the cap', () => {
    expect(usesMultipartUpload(SINGLE_PUT_BYTES + 1)).toBe(true)
    expect(usesMultipartUpload(2 ** 31 + 1)).toBe(true)
  })
})

describe('multipartPartSize', () => {
  test('never goes under eight mebibytes', () => {
    expect(multipartPartSize(SINGLE_PUT_BYTES + 1)).toBe(8 * MIB)
    expect(multipartPartSize(2 ** 31 + 1)).toBe(8 * MIB)
  })

  test('grows so a huge file stays within the part count, rounded to a whole mebibyte', () => {
    const size = 16_000 * 8 * MIB
    const part = multipartPartSize(size)
    expect(part).toBe(13 * MIB)
    expect(part % MIB).toBe(0)
    expect(Math.ceil(size / part)).toBeLessThanOrEqual(10_000)
  })
})
