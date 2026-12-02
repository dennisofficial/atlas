import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import type { Attachment } from '@dltech/atlas-core'

import { ESegmentKind, type MessageSegment } from '../../data/transcript-turns'
import { ETranscriptKind } from '../../data/transcript-items'
import { SegmentView } from '../transcript-segment'

const inlineImage = (args: { source?: string; reference?: true }): Attachment => ({
  id: 'att_1',
  name: 'shot.png',
  mediaType: 'image/png',
  size: 1,
  ...(args.source === undefined ? {} : { source: args.source }),
  ...(args.reference === undefined ? {} : { reference: args.reference }),
  content: { store: 'inline', data: 'AAAA' },
})

const segmentOf = (args: {
  text: string
  attachments?: readonly Attachment[]
}): MessageSegment => ({
  kind: ESegmentKind.Message,
  id: 'seg_1',
  final: true,
  item: {
    kind: ETranscriptKind.Agent,
    id: 'evt_1',
    text: args.text,
    streaming: false,
    ...(args.attachments === undefined ? {} : { attachments: args.attachments }),
  },
})

const render = (segment: MessageSegment) =>
  renderToStaticMarkup(<SegmentView segment={segment} now={0} onOpenChanges={null} resume={null} />)

const count = (html: string, needle: string) => html.split(needle).length - 1

describe('SegmentView captured attachments', () => {
  it('renders a captured reference image once, without a duplicate card', () => {
    const html = render(
      segmentOf({
        text: 'The chart: ![shot](./shot.png)',
        attachments: [inlineImage({ source: './shot.png', reference: true })],
      }),
    )

    expect(count(html, 'data:image/png;base64,AAAA')).toBe(1)
    expect(html).not.toContain('data-slot="local-image-missing"')
  })

  it('keeps an explicit upload as its own card', () => {
    const html = render(
      segmentOf({
        text: 'Here is the file.',
        attachments: [inlineImage({})],
      }),
    )

    expect(html).toContain('data:image/png;base64,AAAA')
    expect(html).toContain('Open shot.png')
  })

  it('marks a reference the host never captured instead of showing a stale source', () => {
    const html = render(
      segmentOf({
        text: 'Missing: ![shot](https://example.com/shot.png)',
        attachments: [],
      }),
    )

    expect(html).toContain('data-slot="local-image-missing"')
    expect(html).not.toContain('src="https://example.com/shot.png"')
  })
})
