import { describe, expect, it } from 'bun:test'

import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import { capturedReferencesOf } from '../captured-references'

const HASH = 'a'.repeat(64)

const referenced: Attachment = {
  id: 'ref-1',
  name: 'chart.png',
  mediaType: 'image/png',
  size: 4096,
  source: '/atlas/home/chart.png',
  reference: true,
  content: { store: EAttachmentStore.Media, hash: HASH },
}

const referencedFile: Attachment = {
  id: 'ref-2',
  name: 'build.log',
  mediaType: 'text/plain',
  size: 512,
  source: '/atlas/home/build.log',
  reference: true,
  content: { store: EAttachmentStore.Media, hash: 'b'.repeat(64) },
}

const standalone: Attachment = {
  id: 'up-1',
  name: 'notes.pdf',
  mediaType: 'application/pdf',
  size: 2048,
  content: {
    store: EAttachmentStore.Upload,
    uploadId: 'up-1',
    pathname: 'composer-uploads/notes.pdf',
  },
}

const stored = new Map([[`media:${HASH}`, 'https://blob/chart.png']])

describe('capturedReferencesOf', () => {
  it('maps a captured reference by its Markdown destination', () => {
    const { bySource } = capturedReferencesOf({
      attachments: [referenced],
      sources: stored,
    })
    expect([...bySource.keys()]).toEqual(['/atlas/home/chart.png'])
    expect(bySource.get('/atlas/home/chart.png')?.uri).toBe('https://blob/chart.png')
  })

  it('shows a captured image once in the thumbnail row from its durable URL', () => {
    const { standalone: rows } = capturedReferencesOf({
      attachments: [referenced],
      sources: stored,
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]?.image).toBe(true)
    expect(rows[0]?.uri).toBe('https://blob/chart.png')
  })

  it('keeps a captured file inline-only', () => {
    const { bySource, standalone: rows } = capturedReferencesOf({
      attachments: [referencedFile],
      sources: new Map(),
    })
    expect([...bySource.keys()]).toEqual(['/atlas/home/build.log'])
    expect(rows).toEqual([])
  })

  it('plays a captured video in the prose, with the stored object to sign again', () => {
    const { bySource, standalone: rows } = capturedReferencesOf({
      attachments: [
        {
          ...standalone,
          name: 'demo.mp4',
          mediaType: 'video/mp4',
          reference: true,
          source: 'demo.mp4',
        },
      ],
      sources: new Map([['upload:composer-uploads/notes.pdf', 'https://blob/demo.mp4']]),
    })
    expect(bySource.get('demo.mp4')).toMatchObject({
      video: true,
      uri: 'https://blob/demo.mp4',
      pathname: 'composer-uploads/notes.pdf',
    })
    expect(rows).toEqual([])
  })

  it('opens a saved document without waiting for a signed download', () => {
    const { bySource, standalone: rows } = capturedReferencesOf({
      attachments: [{ ...standalone, reference: true, source: 'notes.pdf' }],
      sources: new Map(),
    })
    expect(bySource.get('notes.pdf')).toMatchObject({ saved: true, uri: undefined })
    expect(rows).toEqual([])
  })

  it('keeps an explicit upload in the attachment row exactly once', () => {
    const { bySource, standalone: rows } = capturedReferencesOf({
      attachments: [standalone],
      sources: new Map(),
    })
    expect(bySource.size).toBe(0)
    expect(rows.map((view) => view.name)).toEqual(['notes.pdf'])
  })

  it('keeps a reference without a destination in the row', () => {
    const { standalone: rows } = capturedReferencesOf({
      attachments: [{ ...referenced, source: undefined }],
      sources: new Map(),
    })
    expect(rows.map((view) => view.name)).toEqual(['chart.png'])
  })

  it('carries a resolved stored URL onto the view', () => {
    const { bySource } = capturedReferencesOf({
      attachments: [referenced],
      sources: stored,
    })
    expect(bySource.get('/atlas/home/chart.png')?.uri).toBe('https://blob/chart.png')
  })
})
