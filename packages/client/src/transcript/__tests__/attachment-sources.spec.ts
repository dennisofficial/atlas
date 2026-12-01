import { describe, expect, it } from 'bun:test'

import type { Attachment } from '@dltech/atlas-core'

import {
  attachmentFetchesOf,
  attachmentIsImage,
  attachmentSourceOf,
  attachmentUriOf,
} from '../attachment-sources'

const inlineImage: Attachment = {
  id: 'inline-1',
  name: 'cat.png',
  mediaType: 'image/png',
  size: 12,
  content: { store: 'inline', data: 'YWJj' },
}

const storedReport: Attachment = {
  id: 'upload-1',
  name: 'report.pdf',
  mediaType: 'application/pdf',
  size: 2048,
  content: { store: 'upload', uploadId: 'up-1', pathname: 'composer-uploads/report.pdf' },
}

const storedShot: Attachment = {
  id: 'upload-2',
  name: 'shot.png',
  mediaType: 'image/png',
  size: 4096,
  content: { store: 'upload', uploadId: 'up-2', pathname: 'composer-uploads/shot.png' },
}

const mediaShot: Attachment = {
  id: 'media-1',
  name: 'tool.png',
  mediaType: 'image/png',
  size: 4096,
  content: { store: 'media', hash: 'a'.repeat(64) },
}

describe('attachmentSourceOf', () => {
  it('turns inline data into a data URL', () => {
    expect(attachmentSourceOf(inlineImage)).toEqual({
      kind: 'ready',
      uri: 'data:image/png;base64,YWJj',
    })
  })

  it('names the stored upload the surface must download', () => {
    expect(attachmentSourceOf(storedReport)).toEqual({
      kind: 'upload',
      key: 'upload:composer-uploads/report.pdf',
      pathname: 'composer-uploads/report.pdf',
    })
  })

  it('names the media hash the surface must resolve', () => {
    expect(attachmentSourceOf(mediaShot)).toEqual({
      kind: 'media',
      key: `media:${'a'.repeat(64)}`,
      hash: 'a'.repeat(64),
    })
  })
})

describe('attachmentFetchesOf', () => {
  it('keeps the upload and media stores and drops inline data', () => {
    expect(attachmentFetchesOf([inlineImage, storedReport, storedShot, mediaShot])).toEqual([
      {
        kind: 'upload',
        key: 'upload:composer-uploads/report.pdf',
        pathname: 'composer-uploads/report.pdf',
      },
      {
        kind: 'upload',
        key: 'upload:composer-uploads/shot.png',
        pathname: 'composer-uploads/shot.png',
      },
      { kind: 'media', key: `media:${'a'.repeat(64)}`, hash: 'a'.repeat(64) },
    ])
  })
})

describe('attachmentUriOf', () => {
  it('gives a stored report the URL its surface downloaded', () => {
    expect(
      attachmentUriOf({
        attachment: storedReport,
        sources: new Map([['upload:composer-uploads/report.pdf', 'https://blob/report.pdf']]),
      }),
    ).toBe('https://blob/report.pdf')
  })

  it('stays undefined until the download answers, so nothing claims a URL early', () => {
    expect(attachmentUriOf({ attachment: storedReport, sources: new Map() })).toBeUndefined()
  })

  it('draws inline data without a download', () => {
    expect(attachmentUriOf({ attachment: inlineImage, sources: new Map() })).toBe(
      'data:image/png;base64,YWJj',
    )
  })
})

describe('attachmentIsImage', () => {
  it('separates a preview from a file card', () => {
    expect(attachmentIsImage(storedShot)).toBe(true)
    expect(attachmentIsImage(storedReport)).toBe(false)
  })
})
