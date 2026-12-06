import { describe, expect, it } from 'bun:test'

import { MAX_PROJECT_PHOTO_UPLOAD_BYTES } from '@dltech/atlas-wire/web'

import {
  bareBase64Of,
  base64ByteLengthOf,
  PHOTO_TOO_LARGE,
  photoUploadProblemOf,
} from '../project-photo-upload'

describe('project photo upload', () => {
  it('strips a data URL prefix', () => {
    expect(bareBase64Of('data:image/jpeg;base64,QUJD')).toBe('QUJD')
    expect(bareBase64Of('QUJD')).toBe('QUJD')
  })

  it('measures decoded bytes from base64, padding included', () => {
    expect(base64ByteLengthOf('QUJD')).toBe(3)
    expect(base64ByteLengthOf('QUI=')).toBe(2)
    expect(base64ByteLengthOf('QQ==')).toBe(1)
  })

  it('rejects a photo over the upload cap', () => {
    const atCap = 'A'.repeat(Math.floor(MAX_PROJECT_PHOTO_UPLOAD_BYTES / 3) * 4)
    expect(photoUploadProblemOf(atCap)).toBeNull()
    expect(photoUploadProblemOf(`${atCap}AAAAAAAA`)).toBe(PHOTO_TOO_LARGE)
  })
})
