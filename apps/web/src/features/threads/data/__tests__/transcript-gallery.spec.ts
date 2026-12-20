import { describe, expect, it } from 'bun:test'

import type { Attachment } from '@dltech/atlas-core'
import { EWorkAction } from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import { markdownImagesOf } from '../markdown-images'
import { EGallerySource, galleryOf } from '../transcript-gallery'
import { ETranscriptKind, type TranscriptItem } from '../transcript-items'
import { turnsOf } from '../transcript-turns'

const upload = (args: { id: string; name: string; mediaType: string }): Attachment => ({
  id: args.id,
  name: args.name,
  mediaType: args.mediaType,
  size: 4,
  content: {
    store: 'upload',
    uploadId: `up-${args.id}`,
    pathname: `composer-uploads/${args.name}`,
  },
})

const shot = upload({ id: 'att-shot', name: 'shot.png', mediaType: 'image/png' })
const report = upload({ id: 'att-pdf', name: 'report.pdf', mediaType: 'application/pdf' })
const captured: Attachment = {
  ...upload({ id: 'att-plot', name: 'plot.png', mediaType: 'image/png' }),
  source: '/work/plot.png',
  reference: true,
}

const picture = {
  kind: 'media',
  media: { hash: 'a'.repeat(64), mediaType: 'image/png', size: 4, width: 8, height: 6 },
} as const

const readTool: TranscriptItem = {
  kind: ETranscriptKind.Tools,
  id: 't1',
  calls: [
    {
      id: 'call-1',
      kind: EToolKind.Read,
      state: EToolState.Done,
      label: 'read',
      work: {
        action: EWorkAction.Read,
        path: null,
        running: false,
        failed: false,
        live: 'Reading a file',
      },
      image: { id: 'call-1#image', picture, alt: 'read.png' },
    },
  ],
}

const items: TranscriptItem[] = [
  { kind: ETranscriptKind.User, id: 'u1', text: 'look', attachments: [shot, report] },
  readTool,
  {
    kind: ETranscriptKind.Agent,
    id: 'a1',
    text: 'Here ![plot](/work/plot.png) and ![diagram](docs/diagram.png) and ![web](https://x.test/a.png)\n\n```\n![skipped](in-code.png)\n```',
    streaming: false,
    attachments: [captured],
  },
]

describe('galleryOf', () => {
  it('lists every image of the thread in transcript order and skips files', () => {
    const gallery = galleryOf(turnsOf({ items, working: false }))

    expect(gallery.map((entry) => [entry.turnId, entry.id, entry.alt])).toEqual([
      ['u1', 'att-shot', 'shot.png'],
      ['turn:u1', 'call-1#image', 'read.png'],
      ['turn:u1', 'att-plot', 'plot'],
      ['turn:u1', 'docs/diagram.png', 'diagram'],
    ])
    expect(gallery.map((entry) => entry.source.kind)).toEqual([
      EGallerySource.Attachment,
      EGallerySource.Picture,
      EGallerySource.Attachment,
      EGallerySource.Context,
    ])
  })

  it('keeps the path of each image the agent showed', () => {
    const named: TranscriptItem[] = [
      { kind: ETranscriptKind.User, id: 'u1', text: 'look', attachments: [shot] },
      {
        kind: ETranscriptKind.Tools,
        id: 't1',
        calls: [
          {
            id: 'call-1',
            kind: EToolKind.Read,
            state: EToolState.Done,
            label: 'read',
            work: {
              action: EWorkAction.Read,
              path: null,
              running: false,
              failed: false,
              live: 'Reading a file',
            },
            image: { id: 'call-1#image', picture, alt: 'read.png', path: '/work/read.png' },
          },
        ],
      },
      {
        kind: ETranscriptKind.Agent,
        id: 'a1',
        text: 'Here ![Variant A](/work/plot.png) and ![Variant B](mocks/b.png)',
        streaming: false,
        attachments: [captured],
      },
    ]

    expect(
      galleryOf(turnsOf({ items: named, working: false })).map((entry) => [entry.alt, entry.path]),
    ).toEqual([
      ['shot.png', undefined],
      ['read.png', '/work/read.png'],
      ['Variant A', '/work/plot.png'],
      ['Variant B', 'mocks/b.png'],
    ])
  })

  it('keeps one entry when a turn shows the same image twice', () => {
    const twice: TranscriptItem[] = [
      { kind: ETranscriptKind.User, id: 'u1', text: 'hi' },
      {
        kind: ETranscriptKind.Agent,
        id: 'a1',
        text: '![a](one.png) ![b](one.png)',
        streaming: false,
      },
    ]

    expect(galleryOf(turnsOf({ items: twice, working: false })).map((entry) => entry.id)).toEqual([
      'one.png',
    ])
  })
  it('lists the attachments of a user turn before the local images of its text', () => {
    const user: TranscriptItem[] = [
      {
        kind: ETranscriptKind.User,
        id: 'u1',
        text: 'see ![mock](design/mock.png) and ![web](https://x.test/a.png)',
        attachments: [shot],
      },
    ]

    expect(
      galleryOf(turnsOf({ items: user, working: false })).map((entry) => [
        entry.id,
        entry.source.kind,
      ]),
    ).toEqual([
      ['att-shot', EGallerySource.Attachment],
      ['design/mock.png', EGallerySource.Context],
    ])
  })

  it('keeps a reference-style captured image in the gallery', () => {
    const referenced: TranscriptItem[] = [
      { kind: ETranscriptKind.User, id: 'u1', text: 'plot it' },
      {
        kind: ETranscriptKind.Agent,
        id: 'a1',
        text: 'Here ![chart][plot]\n\n[plot]: /work/plot.png',
        streaming: false,
        attachments: [captured],
      },
    ]

    expect(
      galleryOf(turnsOf({ items: referenced, working: false })).map((entry) => [
        entry.id,
        entry.alt,
      ]),
    ).toEqual([['att-plot', 'chart']])
  })

  it('routes a sandbox: absolute alias with and without its captured attachment', () => {
    const sandboxCaptured: Attachment = {
      ...upload({ id: 'att-choose', name: 'choose.png', mediaType: 'image/png' }),
      source: 'sandbox:/atlas/home/context/artifacts/choose.png',
      reference: true,
    }
    const withAttachment: TranscriptItem[] = [
      {
        kind: ETranscriptKind.Agent,
        id: 'a1',
        text: 'Here ![choose](sandbox:/atlas/home/context/artifacts/choose.png)',
        streaming: false,
        attachments: [sandboxCaptured],
      },
    ]
    const withoutAttachment: TranscriptItem[] = [
      {
        kind: ETranscriptKind.Agent,
        id: 'a1',
        text: 'Here ![join](sandbox:/atlas/home/context/artifacts/join.png)',
        streaming: false,
      },
    ]

    expect(
      galleryOf(turnsOf({ items: withAttachment, working: false })).map((entry) => [
        entry.id,
        entry.source.kind,
      ]),
    ).toEqual([['att-choose', EGallerySource.Attachment]])
    expect(
      galleryOf(turnsOf({ items: withoutAttachment, working: false })).map((entry) => [
        entry.id,
        entry.source,
      ]),
    ).toEqual([
      [
        'sandbox:/atlas/home/context/artifacts/join.png',
        { kind: EGallerySource.Context, path: 'sandbox:/atlas/home/context/artifacts/join.png' },
      ],
    ])
  })

  it('drops a sandbox authority image from the gallery', () => {
    const external: TranscriptItem[] = [
      {
        kind: ETranscriptKind.Agent,
        id: 'a1',
        text: 'Here ![x](sandbox://host/a.png)',
        streaming: false,
      },
    ]

    expect(galleryOf(turnsOf({ items: external, working: false }))).toEqual([])
  })

  it('marks the images an ended turn hides in its fold', () => {
    const ended: TranscriptItem[] = [
      { kind: ETranscriptKind.User, id: 'u1', text: 'go', at: '2026-12-07T10:00:00.000Z' },
      {
        kind: ETranscriptKind.Agent,
        id: 'a0',
        text: 'first ![draft](draft.png)',
        streaming: false,
        at: '2026-12-07T10:00:01.000Z',
      },
      { ...readTool, at: '2026-12-07T10:00:02.000Z' },
      {
        kind: ETranscriptKind.Agent,
        id: 'a1',
        text: 'done',
        streaming: false,
        at: '2026-12-07T10:00:03.000Z',
      },
    ]

    expect(
      galleryOf(turnsOf({ items: ended, working: false })).map((entry) => [entry.id, entry.folded]),
    ).toEqual([
      ['draft.png', true],
      ['call-1#image', false],
    ])
  })
})

describe('markdownImagesOf', () => {
  it('reads inline images outside code', () => {
    expect(markdownImagesOf('![a](<a b.png>) `![c](c.png)` ![d](d.png "title")')).toEqual([
      { path: 'a b.png', alt: 'a' },
      { path: 'd.png', alt: 'd' },
    ])
  })

  it('resolves reference-style images through their definitions', () => {
    expect(markdownImagesOf('![chart][plot] and ![Plot]\n\n[plot]: </work/plot one.png>')).toEqual([
      { path: '/work/plot one.png', alt: 'chart' },
      { path: '/work/plot one.png', alt: 'Plot' },
    ])
  })

  it('skips images inside fenced and indented code', () => {
    expect(
      markdownImagesOf(
        '```md\n![a](a.png)\n```\n\n    ![b](b.png)\n\n~~~\n![c][c]\n~~~\n\n[c]: c.png',
      ),
    ).toEqual([])
  })
})
