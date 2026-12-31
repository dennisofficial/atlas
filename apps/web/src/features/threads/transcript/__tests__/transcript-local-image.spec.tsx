import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

import type { ContextMirrorReadOutput } from '@dltech/atlas-protocol'

import { contextFileKey } from '@/features/sessions/data/context-files'
import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

import { ToolPictureSessionProvider } from '../tool-picture-session'
import { TranscriptMarkdown } from '../transcript-markdown'
import { IMAGE_NOT_AVAILABLE, TranscriptLocalImage } from '../transcript-local-image'

const SESSION = 'ses_1'

const render = (args: { path: string; seeded?: ContextMirrorReadOutput }) => {
  const client = createTestQueryClient()
  if (args.seeded !== undefined)
    client.setQueryData(
      contextFileKey({ sessionId: SESSION, path: 'artifacts/a1.png' }),
      args.seeded,
    )
  return renderToStaticMarkup(
    <TestQueryProvider client={client}>
      <ToolPictureSessionProvider value={SESSION}>
        <TranscriptLocalImage path={args.path} alt="A1" />
      </ToolPictureSessionProvider>
    </TestQueryProvider>,
  )
}

const IMAGE: ContextMirrorReadOutput = {
  file: {
    type: 'image',
    path: 'artifacts/a1.png',
    mime: 'image/png',
    bytes: 4,
    url: 'https://blob.example/a1.png?sig=1',
    downloadUrl: 'https://blob.example/a1.png?download=1',
  },
}

const VIDEO: ContextMirrorReadOutput = {
  file: {
    type: 'video',
    path: 'artifacts/a1.png',
    mime: 'video/mp4',
    bytes: 4,
    url: 'https://blob.example/a1.mp4?sig=1',
    downloadUrl: 'https://blob.example/a1.mp4?download=1',
  },
}

describe('TranscriptLocalImage', () => {
  it('plays a context video from its mirror url', () => {
    const html = render({ path: '/atlas/home/context/artifacts/a1.png', seeded: VIDEO })

    expect(html).toContain('<video')
    expect(html).toContain('src="https://blob.example/a1.mp4?sig=1"')
    expect(html).toContain('aria-label="A1"')
    expect(html).not.toContain('Not an image')
  })

  it('names a file that is neither an image nor a video', () => {
    const html = render({
      path: '/atlas/home/context/artifacts/a1.png',
      seeded: {
        file: {
          ...VIDEO.file,
          type: 'binary',
          mime: 'application/pdf',
          bytes: 4,
          url: 'u',
          downloadUrl: 'd',
        },
      },
    })

    expect(html).toContain('Not an image or a video')
  })

  it('shows a context image from its mirror url', () => {
    for (const path of [
      '/atlas/home/context/artifacts/a1.png',
      `/atlas/home/sessions/${SESSION}/context/artifacts/a1.png`,
      '$ATLAS_CONTEXT_DIR/artifacts/a1.png',
    ]) {
      const html = render({ path, seeded: IMAGE })

      expect(html).toContain('src="https://blob.example/a1.png?sig=1"')
      expect(html).toContain('alt="A1"')
    }
  })

  it('renders sandbox images in a saved reply with no captures', () => {
    const client = createTestQueryClient()
    const filenames = ['choose.png', 'join.png']
    for (const name of filenames) {
      const path = `artifacts/${name}`
      client.setQueryData(contextFileKey({ sessionId: SESSION, path }), {
        file: { ...IMAGE.file, path, url: `https://blob.example/${name}` },
      })
    }
    const html = renderToStaticMarkup(
      <TestQueryProvider client={client}>
        <ToolPictureSessionProvider value={SESSION}>
          <TranscriptMarkdown>
            {
              '![Choices](sandbox:/atlas/home/context/artifacts/choose.png)\n\n![Join](sandbox:/atlas/home/context/artifacts/join.png)'
            }
          </TranscriptMarkdown>
        </ToolPictureSessionProvider>
      </TestQueryProvider>,
    )
    for (const name of filenames) expect(html).toContain(`src="https://blob.example/${name}"`)
  })

  it('holds a placeholder while the mirror has not read the file', () => {
    const html = render({ path: '$ATLAS_CONTEXT_DIR/artifacts/a1.png' })

    expect(html).toContain('data-slot="local-image-pending"')
    expect(html).not.toContain('<img')
  })

  it('names the path of an image outside the context folder', () => {
    const html = render({ path: '/atlas/home/uploads/shot.png' })

    expect(html).toContain('data-slot="local-image-missing"')
    expect(html).toContain('/atlas/home/uploads/shot.png')
  })

  it('shows an uncached remote image as not available, on its own line', () => {
    const html = render({ path: 'https://example.invalid/a.png' })

    expect(html).toContain(`<span>${IMAGE_NOT_AVAILABLE}</span>`)
    expect(html).toContain('https://example.invalid/a.png')
    expect(html).not.toContain('cached')
    expect(html).not.toContain('italic')
    expect(html).toMatch(/data-slot="local-image-missing" class="[^"]*\bflex\b[^"]*\bflex-col\b/)
  })

  it('does not read the old context folder of another session', () => {
    const html = render({
      path: '/atlas/home/sessions/ses_2/context/artifacts/a1.png',
      seeded: IMAGE,
    })

    expect(html).toContain('data-slot="local-image-missing"')
    expect(html).not.toContain('<img')
  })
})
