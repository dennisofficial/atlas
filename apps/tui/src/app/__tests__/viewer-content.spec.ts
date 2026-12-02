import { describe, expect, it } from 'bun:test'
import { EContextFileKind } from '@dltech/atlas-core'

import { viewerContentOf } from '../viewer-content'

const media = (kind: EContextFileKind.Image | EContextFileKind.Audio, mime: string) => ({
  type: 'media' as const,
  path: 'docs/a',
  kind,
  mime,
  base64: 'AAEC',
  bytes: 3,
})

describe('viewerContentOf', () => {
  it('draws a media image in the terminal', () => {
    expect(viewerContentOf(media(EContextFileKind.Image, 'image/png'))).toEqual({
      type: 'image',
      data: 'AAEC',
      mediaType: 'image/png',
    })
  })

  it('shows audio and video as binary', () => {
    expect(viewerContentOf(media(EContextFileKind.Audio, 'audio/mpeg'))).toEqual({
      type: 'binary',
      data: 'AAEC',
      bytes: 3,
    })
  })

  it('passes text through', () => {
    const text = { type: 'text' as const, path: 'a.ts', content: 'x', truncated: false, bytes: 1 }
    expect(viewerContentOf(text)).toBe(text)
  })
})
