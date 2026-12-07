import { describe, expect, it } from 'bun:test'

import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import { ENoticeTone } from '../../notice-fields'
import { EMessageAuthor, ERowKind, type MessageRow, type ThreadRow } from '../../row-types'
import {
  attachmentImageKeyOf,
  EGallerySource,
  galleryCounterOf,
  galleryOf,
  markdownImageKeyOf,
  pageIndexOf,
} from '../gallery'
import { publishGalleryClose, subscribeGalleryClose } from '../gallery-close'

const HASH = 'a'.repeat(64)

const screenshot: Attachment = {
  id: 'shot',
  name: 'shot.png',
  mediaType: 'image/png',
  size: 10,
  content: { store: EAttachmentStore.Upload, uploadId: 'up', pathname: 'uploads/shot.png' },
  image: { width: 40, height: 30 },
}

const chart: Attachment = {
  id: 'chart',
  name: 'chart.png',
  mediaType: 'image/png',
  size: 20,
  source: '/atlas/home/chart.png',
  reference: true,
  content: { store: EAttachmentStore.Media, hash: HASH },
}

const log: Attachment = {
  id: 'log',
  name: 'build.log',
  mediaType: 'text/plain',
  size: 5,
  content: { store: EAttachmentStore.Media, hash: 'b'.repeat(64) },
}

const messageOf = (patch: Partial<MessageRow> & { id: string }): MessageRow => ({
  kind: ERowKind.Message,
  author: EMessageAuthor.Atlas,
  at: undefined,
  text: '',
  streaming: false,
  steer: false,
  attachments: [],
  ...patch,
})

const rows: ThreadRow[] = [
  messageOf({ id: 'u1', author: EMessageAuthor.You, text: 'look', attachments: [screenshot, log] }),
  {
    kind: ERowKind.Images,
    id: 'w1',
    images: [
      {
        id: 'call-1#image',
        hash: 'c'.repeat(64),
        alt: 'a.png',
        width: 100,
        height: 50,
        mediaType: 'image/png',
        size: 30,
      },
    ],
  },
  messageOf({
    id: 'a1',
    text: 'Here ![chart](/atlas/home/chart.png) and ![](https://x/y.png) and ![local](./z.png)',
    attachments: [chart],
  }),
  {
    kind: ERowKind.Notice,
    id: 'n1',
    at: undefined,
    title: 'Sub-agent reported',
    body: '',
    tone: ENoticeTone.Ok,
    attachments: [{ ...screenshot, id: 'shot-2' }],
  },
]

describe('galleryOf', () => {
  it('collects every transcript image in row order with stable ids', () => {
    const gallery = galleryOf(rows)
    expect(gallery.map((photo) => [photo.id, photo.rowId])).toEqual([
      [attachmentImageKeyOf('shot'), 'u1'],
      ['call-1#image', 'w1'],
      [attachmentImageKeyOf('chart'), 'a1'],
      [markdownImageKeyOf({ rowId: 'a1', source: 'https://x/y.png' }), 'a1'],
      [attachmentImageKeyOf('shot-2'), 'n1'],
    ])
  })

  it('keeps how each image loads and its size', () => {
    const [shot, picture, referenced, remote] = galleryOf(rows)
    expect(shot?.source).toEqual({ kind: EGallerySource.Upload, pathname: 'uploads/shot.png' })
    expect(shot?.width).toBe(40)
    expect(picture?.source).toEqual({ kind: EGallerySource.Media, hash: 'c'.repeat(64) })
    expect(referenced?.source).toEqual({ kind: EGallerySource.Media, hash: HASH })
    expect(remote?.source).toEqual({ kind: EGallerySource.Ready, uri: 'https://x/y.png' })
    expect(remote?.name).toBe('Image')
  })

  it('puts a user message attachments before its text images and an agent one after', () => {
    const user = messageOf({
      id: 'u2',
      author: EMessageAuthor.You,
      text: '![a](https://x/a.png)',
      attachments: [screenshot],
    })
    const agent = { ...user, id: 'a2', author: EMessageAuthor.Atlas }
    expect(galleryOf([user]).map((photo) => photo.id)).toEqual([
      attachmentImageKeyOf('shot'),
      markdownImageKeyOf({ rowId: 'u2', source: 'https://x/a.png' }),
    ])
    expect(galleryOf([agent]).map((photo) => photo.id)).toEqual([
      markdownImageKeyOf({ rowId: 'a2', source: 'https://x/a.png' }),
      attachmentImageKeyOf('shot'),
    ])
  })

  it('lists an image once when the text and the attachments both show it', () => {
    const agent = messageOf({ id: 'a3', text: '![c](/atlas/home/chart.png)', attachments: [chart] })
    expect(galleryOf([agent]).map((photo) => photo.id)).toEqual([attachmentImageKeyOf('chart')])
  })

  it('leaves out an image written inside fenced or inline code', () => {
    const agent = messageOf({
      id: 'a4',
      text: ['```md', '![f](https://x/f.png)', '```', 'Use `![i](https://x/i.png)` here.'].join(
        '\n',
      ),
    })
    expect(galleryOf([agent])).toEqual([])
  })

  it('reads a reference-style image through its definition', () => {
    const agent = messageOf({
      id: 'a5',
      text: ['See ![plot][p]', '', '[p]: https://x/plot.png'].join('\n'),
    })
    expect(galleryOf([agent]).map((photo) => [photo.id, photo.name])).toEqual([
      [markdownImageKeyOf({ rowId: 'a5', source: 'https://x/plot.png' }), 'plot'],
    ])
  })
})

describe('gallery paging', () => {
  it('counts only a gallery of more than one image', () => {
    expect(galleryCounterOf({ index: 2, count: 20 })).toBe('3 of 20')
    expect(galleryCounterOf({ index: 0, count: 1 })).toBeUndefined()
  })

  it('maps a scroll offset to a page inside the gallery', () => {
    expect(pageIndexOf({ offset: 0, width: 400, count: 3 })).toBe(0)
    expect(pageIndexOf({ offset: 790, width: 400, count: 3 })).toBe(2)
    expect(pageIndexOf({ offset: 4000, width: 400, count: 3 })).toBe(2)
    expect(pageIndexOf({ offset: -50, width: 400, count: 3 })).toBe(0)
    expect(pageIndexOf({ offset: 400, width: 0, count: 3 })).toBe(0)
  })
})

describe('gallery close', () => {
  it('tells each subscriber which image was last viewed until it unsubscribes', () => {
    const heard: string[] = []
    const unsubscribe = subscribeGalleryClose((close) =>
      heard.push(`${close.owner}/${close.photoId}`),
    )
    publishGalleryClose({ owner: 't1', photoId: 'p3' })
    unsubscribe()
    publishGalleryClose({ owner: 't1', photoId: 'p4' })
    expect(heard).toEqual(['t1/p3'])
  })
})
