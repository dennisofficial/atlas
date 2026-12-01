import { describe, expect, it } from 'bun:test'

import type { Attachment } from '@dltech/atlas-core'

import { attachmentViewsOf } from '../attachment-views'

const storedShot: Attachment = {
  id: 'upload-1',
  name: 'shot.png',
  mediaType: 'image/png',
  size: 4096,
  content: { store: 'upload', uploadId: 'up-1', pathname: 'composer-uploads/shot.png' },
}

const storedReport: Attachment = {
  id: 'upload-2',
  name: 'report.pdf',
  mediaType: 'application/pdf',
  size: 2048,
  content: { store: 'upload', uploadId: 'up-2', pathname: 'composer-uploads/report.pdf' },
}

describe('attachmentViewsOf', () => {
  it('gives a stored image the download URL as its preview source', () => {
    expect(
      attachmentViewsOf({
        attachments: [storedShot],
        urls: new Map([['upload:composer-uploads/shot.png', 'https://blob/shot.png']]),
      }),
    ).toEqual([{ id: 'upload-1', name: 'shot.png', src: 'https://blob/shot.png' }])
  })

  it('gives a stored file a real href instead of a name-only card', () => {
    expect(
      attachmentViewsOf({
        attachments: [storedReport],
        urls: new Map([['upload:composer-uploads/report.pdf', 'https://blob/report.pdf']]),
      }),
    ).toEqual([{ id: 'upload-2', name: 'report.pdf', href: 'https://blob/report.pdf' }])
  })

  it('claims no URL when the download has not answered', () => {
    expect(attachmentViewsOf({ attachments: [storedReport], urls: new Map() })).toEqual([
      { id: 'upload-2', name: 'report.pdf' },
    ])
  })

  it('keeps inline images without a fetch', () => {
    const inline: Attachment = {
      id: 'inline-1',
      name: 'cat.png',
      mediaType: 'image/png',
      size: 3,
      content: { store: 'inline', data: 'YWJj' },
    }
    expect(attachmentViewsOf({ attachments: [inline], urls: new Map() })).toEqual([
      { id: 'inline-1', name: 'cat.png', src: 'data:image/png;base64,YWJj' },
    ])
  })
})
