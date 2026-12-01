import { testRender } from '@opentui/react/test-utils'
import { createTestRenderer } from '@opentui/core/testing'
import { createRoot } from '@opentui/react'
import { afterEach, describe, expect, it } from 'bun:test'
import { act, type ReactNode } from 'react'
import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import type { ModelSaidEntry } from '@dltech/atlas-client/transcript'
import { EAuthor, EEntryKind } from '../../store'
import { applyAttachmentDownloadSession } from '../attachment-download-store'
import { ModelSaidBlock, attachmentSourcesOf } from '../components/blocks/model-said-block'
import { EntryView } from '../components/entry-view'
import { installLinkClickOpen } from '../link-click'
import { bindPathLinks, unbindPathLinks } from '../path-links'
import { teardown } from '../markdown/__tests__/harness'

const WIDE = { width: 120, height: 30 }

const HASH = 'a'.repeat(64)

const destination = 'file:///atlas/home/context/artifacts/build.log'
const imageDestination = '/atlas/home/chart.png'
const capturedDestination = 'file:///tmp/report.md'

const log: Attachment = {
  id: 'up_1',
  name: 'build.log',
  mediaType: 'text/plain',
  size: 24,
  source: destination,
  reference: true,
  content: { store: EAttachmentStore.Upload, uploadId: 'up_1', pathname: 'a/build.log' },
}

const chart: Attachment = {
  id: 'media_1',
  name: 'chart.png',
  mediaType: 'image/png',
  size: 4096,
  source: imageDestination,
  reference: true,
  content: { store: EAttachmentStore.Media, hash: HASH },
}

const report: Attachment = {
  id: 'up_report',
  name: 'report.md',
  mediaType: 'text/markdown',
  size: 12,
  source: capturedDestination,
  reference: true,
  content: { store: EAttachmentStore.Upload, uploadId: 'up_report', pathname: 'a/report.md' },
}

const reply = (over: Partial<ModelSaidEntry> = {}): ModelSaidEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key: 'm1',
  text: `the failing run: [build.log](${destination})`,
  streaming: false,
  interrupted: false,
  muted: false,
  ...over,
})

const reportReply = (over: Partial<ModelSaidEntry> = {}): ModelSaidEntry =>
  reply({ text: `the report: [report](${capturedDestination})`, attachments: [report], ...over })

const signerPending = { sessionId: 'session-1', downloadUpload: () => new Promise<never>(() => {}) }

const signerThrows = {
  sessionId: 'session-1',
  downloadUpload: async (): Promise<never> => {
    throw new Error('expired link')
  },
}

afterEach(() => {
  applyAttachmentDownloadSession(undefined)
  unbindPathLinks()
})

type Frame = { captureCharFrame: () => string }

const pointOf = (frame: Frame, needle: string): { x: number; y: number } | null => {
  const lines = frame.captureCharFrame().split('\n')
  const row = lines.findIndex((line) => line.includes(needle))
  if (row < 0) return null
  const x = (lines[row] ?? '').indexOf(needle)
  return x < 0 ? null : { x, y: row }
}

const shown = async (entry: ModelSaidEntry): Promise<string> => {
  const setup = await testRender(
    <box flexDirection="column">
      <EntryView entry={entry} width={110} />
    </box>,
    WIDE,
  )
  try {
    await setup.flush()
    return setup.captureCharFrame()
  } finally {
    await teardown(setup)
  }
}

const entryAt = (entry: ModelSaidEntry): ReactNode => (
  <box flexDirection="column">
    <EntryView entry={entry} width={110} />
  </box>
)

const linkAt = async (args: { entry: ModelSaidEntry; needle: string }): Promise<string | null> => {
  const setup = await testRender(entryAt(args.entry), WIDE)
  try {
    await setup.flush()
    await Bun.sleep(5)
    await setup.flush()
    const point = pointOf(setup, args.needle)
    if (point === null) return null
    return setup.renderer.getLinkAt(point.x, point.y)
  } finally {
    await teardown(setup)
  }
}

const clicked = async (args: {
  entry: ModelSaidEntry
  needle: string
}): Promise<{ opened: string[]; openedFiles: { path: string; line?: number }[] }> => {
  bindPathLinks({ resolve: (mention) => ({ path: mention.path }) })
  const opened: string[] = []
  const openedFiles: { path: string; line?: number }[] = []
  const setup = await testRender(entryAt(args.entry), WIDE)
  installLinkClickOpen({
    renderer: setup.renderer,
    openUrl: (url) => opened.push(url),
    openFile: (file) => openedFiles.push(file),
  })
  try {
    await setup.flush()
    await Bun.sleep(5)
    await setup.flush()
    const point = pointOf(setup, args.needle)
    if (point !== null) await setup.mockMouse.click(point.x, point.y)
    await setup.flush()
    return { opened, openedFiles }
  } finally {
    await teardown(setup)
  }
}

const tallyOf = (frame: string, text: string): number => frame.split(text).length - 1

describe('a reply that captured a local file link', () => {
  it('names the captured attachment once', async () => {
    const alone = await shown(reply())
    const withFile = await shown(reply({ attachments: [log] }))

    expect(withFile).toContain('the failing run')
    expect(tallyOf(withFile, 'build.log') - tallyOf(alone, 'build.log')).toBe(1)
  })

  it('opens the stored URL from the prose link, never the sandbox path', async () => {
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async () => ({ found: true, downloadUrl: 'https://blob/build.log' }),
    })
    expect(await linkAt({ entry: reply({ attachments: [log] }), needle: 'build.log' })).toBe(
      'https://blob/build.log',
    )
  })
})

describe('a reply that captured a media image', () => {
  it('opens the signed media URL from the prose link, never the sandbox path', async () => {
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async () => ({ found: false }),
      mediaUrl: async () => ({ url: 'https://blob/chart.png' }),
    })
    const entry = reply({
      text: `see [shot](${imageDestination})`,
      attachments: [chart],
    })
    expect(await linkAt({ entry, needle: 'shot' })).toBe('https://blob/chart.png')
  })

  it('is no link at all when the media URL cannot be resolved', async () => {
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async () => ({ found: false }),
      mediaUrl: async () => {
        throw new Error('expired link')
      },
    })
    const entry = reply({
      text: `see [shot](${imageDestination})`,
      attachments: [chart],
    })
    expect(await linkAt({ entry, needle: 'shot' })).toBeNull()
  })
})

describe('a captured link whose signer has not answered', () => {
  it('is not a link while the lookup is pending', async () => {
    applyAttachmentDownloadSession(signerPending)
    expect(await linkAt({ entry: reportReply(), needle: 'report' })).toBeNull()
  })

  it('opens no local target when clicked while pending', async () => {
    applyAttachmentDownloadSession(signerPending)
    expect(await clicked({ entry: reportReply(), needle: 'report' })).toEqual({
      opened: [],
      openedFiles: [],
    })
  })
})

describe('a captured link whose signer rejected it', () => {
  it('is not a link when the file is no longer stored', async () => {
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async () => ({ found: false }),
    })
    expect(await linkAt({ entry: reportReply(), needle: 'report' })).toBeNull()
  })

  it('is not a link when the signer throws', async () => {
    applyAttachmentDownloadSession(signerThrows)
    expect(await linkAt({ entry: reportReply(), needle: 'report' })).toBeNull()
  })

  it('opens no local target when clicked after the signer threw', async () => {
    applyAttachmentDownloadSession(signerThrows)
    expect(await clicked({ entry: reportReply(), needle: 'report' })).toEqual({
      opened: [],
      openedFiles: [],
    })
  })
})

describe('ordinary Markdown beside a captured source', () => {
  it('keeps an uncaptured web link clickable', async () => {
    applyAttachmentDownloadSession(signerThrows)
    const entry = reply({
      text: `read [docs](https://example.com/docs) then [report](${capturedDestination})`,
      attachments: [report],
    })

    expect(await linkAt({ entry, needle: 'docs' })).toBe('https://example.com/docs')
    expect(await clicked({ entry, needle: 'docs' })).toEqual({
      opened: ['https://example.com/docs'],
      openedFiles: [],
    })
  })
})

describe('useStoredUrls', () => {
  it('drops a resolved URL when the captured source changes', async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    const alpha: Attachment = {
      ...report,
      id: 'up_alpha',
      source: 'file:///tmp/alpha.md',
      content: { store: EAttachmentStore.Upload, uploadId: 'up_alpha', pathname: 'a/alpha.md' },
    }
    const beta: Attachment = {
      ...report,
      id: 'up_beta',
      source: 'file:///tmp/beta.md',
      content: { store: EAttachmentStore.Upload, uploadId: 'up_beta', pathname: 'a/beta.md' },
    }
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async ({ pathname }) =>
        pathname === 'a/alpha.md'
          ? { found: true, downloadUrl: 'https://blob/alpha.md' }
          : { found: false },
    })

    const setup = await createTestRenderer(WIDE)
    const root = createRoot(setup.renderer)
    const first = reply({ text: `one [alpha](file:///tmp/alpha.md)`, attachments: [alpha] })
    const second = reply({ text: `two [beta](file:///tmp/beta.md)`, attachments: [beta] })

    try {
      await act(async () => {
        root.render(<ModelSaidBlock entry={first} width={110} />)
        await setup.flush()
      })
      await Bun.sleep(5)
      await setup.flush()
      const firstPoint = pointOf(setup, 'alpha')
      expect(
        firstPoint === null ? null : setup.renderer.getLinkAt(firstPoint.x, firstPoint.y),
      ).toBe('https://blob/alpha.md')

      await act(async () => {
        root.render(<ModelSaidBlock entry={second} width={110} />)
        await setup.flush()
      })
      await Bun.sleep(5)
      await setup.flush()
      const secondPoint = pointOf(setup, 'beta')
      expect(
        secondPoint === null ? null : setup.renderer.getLinkAt(secondPoint.x, secondPoint.y),
      ).toBeNull()
    } finally {
      await teardown(setup)
    }
  })
})

describe('attachmentSourcesOf', () => {
  it('keeps an upload that carries a Markdown destination', () => {
    expect(attachmentSourcesOf([log])).toEqual([
      { source: destination, remote: { kind: 'upload', pathname: 'a/build.log' } },
    ])
  })

  it('keeps a media attachment under the same destination', () => {
    expect(attachmentSourcesOf([chart])).toEqual([
      { source: imageDestination, remote: { kind: 'media', hash: HASH } },
    ])
  })

  it('ignores an attachment with no Markdown destination', () => {
    const uploaded: Attachment = {
      ...log,
      id: 'up_2',
      source: undefined,
    }
    expect(attachmentSourcesOf([uploaded])).toEqual([])
  })
})
