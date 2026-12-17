import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import { ETranscriptKind } from '../../data/transcript-kind'
import { ESegmentKind, type BrowserSegment } from '../../data/transcript-turns'
import { SegmentView } from '../transcript-segment'

test('an unconfirmed browser call never gets a success mark or spinner', () => {
  const segment: BrowserSegment = {
    kind: ESegmentKind.Browser,
    id: 'browser:one',
    open: true,
    item: {
      kind: ETranscriptKind.Browser,
      id: 'one',
      group: {
        key: 'one',
        title: 'example.com',
        running: false,
        failed: false,
        actions: [
          {
            callId: 'one',
            label: 'Waiting for the browser',
            pending: true,
            running: false,
            failed: false,
          },
        ],
      },
    },
  }
  const html = renderToStaticMarkup(
    <SegmentView segment={segment} now={0} onOpenChanges={null} resume={null} />,
  )
  expect(html).toContain('Waiting for the browser')
  expect(html).not.toContain('animate-spin')
  expect(html).not.toContain('lucide-circle-check')
})
