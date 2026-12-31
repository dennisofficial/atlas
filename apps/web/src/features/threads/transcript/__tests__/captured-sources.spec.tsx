import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import type { Attachment } from '@dltech/atlas-core'

import { EAttachmentSourceState, type AttachmentSourceQuery } from '../../data/use-attachment-views'
import { CapturedSourcesProvider } from '../captured-sources'
import { TranscriptLocalFile } from '../transcript-local-file'
import { TranscriptLocalImage } from '../transcript-local-image'

const attachmentOf = (source: string, mediaType = 'image/png'): Attachment => ({
  id: `media:${source}`,
  name: 'shot.png',
  mediaType,
  size: 1,
  source,
  content: { store: 'media', hash: 'a'.repeat(64) },
})

const queryOf = (status: EAttachmentSourceState): AttachmentSourceQuery => ({
  statusOf: () => status,
  retry: () => undefined,
  renew: async () => undefined,
})

const renderImage = (args: {
  path: string
  source?: string
  mediaType?: string
  view?: { src?: string } | { href?: string }
  query?: AttachmentSourceQuery
}) =>
  renderToStaticMarkup(
    <CapturedSourcesProvider
      attachments={[attachmentOf(args.source ?? './shot.png', args.mediaType)]}
      views={[{ id: 'a', name: 'shot.png', ...(args.view ?? {}) }]}
      {...(args.query === undefined ? {} : { query: args.query })}
    >
      <TranscriptLocalImage path={args.path} alt="Shot" />
    </CapturedSourcesProvider>,
  )

const renderFile = (args: {
  path: string
  source?: string
  view?: { href?: string }
  query?: AttachmentSourceQuery
}) =>
  renderToStaticMarkup(
    <CapturedSourcesProvider
      attachments={[attachmentOf(args.source ?? 'file:///tmp/report.md', 'text/markdown')]}
      views={[{ id: 'a', name: 'report.md', ...(args.view ?? {}) }]}
      {...(args.query === undefined ? {} : { query: args.query })}
    >
      <TranscriptLocalFile path={args.path}>the report</TranscriptLocalFile>
    </CapturedSourcesProvider>,
  )

const READY = { src: 'https://blob.example/shot.png' }
const READY_FILE = { href: 'https://blob.example/report.md' }

describe('captured transcript sources', () => {
  it('renders a captured image from its stored url', () => {
    const html = renderImage({ path: './shot.png', view: READY })

    expect(html).toContain('src="https://blob.example/shot.png"')
  })

  it('plays a captured video from its stored url', () => {
    const html = renderImage({
      path: './demo.mp4',
      source: './demo.mp4',
      mediaType: 'video/mp4',
      view: { href: 'https://blob.example/demo.mp4' },
    })

    expect(html).toContain('<video')
    expect(html).toContain('src="https://blob.example/demo.mp4"')
    expect(html).not.toContain('<img')
  })

  it('renders a captured file link by its source identity', () => {
    const html = renderFile({ path: 'file:///tmp/report.md', view: READY_FILE })

    expect(html).toContain('href="https://blob.example/report.md"')
    expect(html).toContain('the report')
    expect(html).not.toContain('not cached')
  })

  it('holds a known capture as pending instead of falling back to a mutable source', () => {
    const html = renderImage({
      path: './shot.png',
      query: queryOf(EAttachmentSourceState.Loading),
    })

    expect(html).toContain('data-slot="local-image-pending"')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('not available')
  })

  it('shows a retryable failure when the stored url cannot be resolved', () => {
    const html = renderImage({
      path: './shot.png',
      query: queryOf(EAttachmentSourceState.Failed),
    })

    expect(html).toContain('Image could not load')
    expect(html).toContain('Retry')
  })

  it('shows a retryable file state once a stored link fails', () => {
    const html = renderFile({
      path: 'file:///tmp/report.md',
      query: queryOf(EAttachmentSourceState.Failed),
    })

    expect(html).toContain('could not load')
    expect(html).toContain('Retry')
    expect(html).not.toContain('href=')
  })

  it('shows an honest missing state when no capture matches', () => {
    const html = renderFile({ path: 'other.md' })

    expect(html).not.toContain('href=')
    expect(html).toContain('not cached')
  })

  it('never falls back to a direct remote image when the host saved no capture', () => {
    const html = renderImage({ path: 'https://example.com/logo.png' })

    expect(html).toContain('Image not available')
    expect(html).not.toContain('src="https://example.com/logo.png"')
  })
})
