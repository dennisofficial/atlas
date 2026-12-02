import { describe, expect, it } from 'bun:test'
import { EContextFileKind } from '@dltech/atlas-core'

import { PLAYS_ON_WEB, workspaceFileOf } from '../workspace-file'

const media = (kind: EContextFileKind.Image | EContextFileKind.Video, mime: string) => ({
  type: 'media' as const,
  path: 'docs/shot.png',
  kind,
  mime,
  base64: 'iVBORw0K',
  bytes: 6,
})

describe('workspaceFileOf', () => {
  it('shows a media image from a data URL', () => {
    const read = workspaceFileOf(media(EContextFileKind.Image, 'image/png'))
    expect(read.file).toEqual({
      type: 'image',
      path: 'docs/shot.png',
      mime: 'image/png',
      bytes: 6,
      url: 'data:image/png;base64,iVBORw0K',
      downloadUrl: 'data:image/png;base64,iVBORw0K',
    })
  })

  it('names the clients that play a video', () => {
    expect(workspaceFileOf(media(EContextFileKind.Video, 'video/mp4'))).toEqual({
      file: undefined,
      reason: PLAYS_ON_WEB,
    })
  })

  it('keeps text and refusals as they were', () => {
    const text = { type: 'text' as const, path: 'a.ts', content: 'x', truncated: false, bytes: 1 }
    expect(workspaceFileOf(text).file).toEqual(text)
    expect(workspaceFileOf({ type: 'refused', path: 'a', reason: 'not a file' }).reason).toBe(
      'not a file',
    )
  })
})
