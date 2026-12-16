import { afterEach, describe, expect, it } from 'bun:test'
import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import { applyAttachmentDownloadSession } from '../attachment-download-store'
import { attachmentSourcesOf } from '../components/blocks/model-said-block'
import { unbindPathLinks } from '../path-links'
import {
  capturedDestination,
  chart,
  clicked,
  destination,
  entityReply,
  entityReport,
  escapedReport,
  HASH,
  imageDestination,
  linkAt,
  log,
  mountedModelSaid,
  report,
  reportReply,
  reply,
  SESSION,
  shown,
  signerPending,
  signerThrows,
  snapshotUrlOf,
  tallyOf,
  viewerOf,
} from './model-said-attachments-fixture'

afterEach(() => {
  applyAttachmentDownloadSession(undefined)
  unbindPathLinks()
})

describe('a reply that captured a local file link', () => {
  it('names the captured attachment once', async () => {
    const alone = await shown(reply())
    const withFile = await shown(reply({ attachments: [log] }))

    expect(withFile).toContain('the failing run')
    expect(tallyOf(withFile, 'build.log') - tallyOf(alone, 'build.log')).toBe(1)
  })

  it('opens the Atlas viewer URL for the snapshot, never the sandbox path', async () => {
    applyAttachmentDownloadSession({
      sessionId: SESSION,
      downloadUpload: async () => ({ found: true, downloadUrl: 'https://blob/build.log' }),
    })
    const url = await linkAt({ entry: reply({ attachments: [log] }), needle: 'build.log' })
    expect(snapshotUrlOf(url)).toEqual(
      viewerOf({ uploadId: 'up_1', name: 'build.log', source: destination }),
    )
  })

  it('never asks the session to sign a download of the captured copy', async () => {
    const asked: { threadId: string; pathname: string }[] = []
    applyAttachmentDownloadSession({
      sessionId: SESSION,
      downloadUpload: async (input) => {
        asked.push(input)
        return { found: true, downloadUrl: 'https://blob/build.log' }
      },
    })

    await linkAt({ entry: reply({ attachments: [log] }), needle: 'build.log' })

    expect(asked).toEqual([])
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

describe('a captured link while its signer has not answered', () => {
  it('is the viewer URL, not a pending placeholder', async () => {
    applyAttachmentDownloadSession(signerPending)

    expect(snapshotUrlOf(await linkAt({ entry: reportReply(), needle: 'report' }))).toEqual(
      viewerOf({ uploadId: 'up_report', name: 'report.md', source: capturedDestination }),
    )
  })

  it('opens the viewer when clicked', async () => {
    applyAttachmentDownloadSession(signerPending)

    const opened = await clicked({ entry: reportReply(), needle: 'report' })

    expect(opened.opened.map(snapshotUrlOf)).toEqual([
      viewerOf({ uploadId: 'up_report', name: 'report.md', source: capturedDestination }),
    ])
    expect(opened.openedFiles).toEqual([])
  })
})

describe('a captured link whose signer rejected it', () => {
  it('is still the viewer URL, never a local path', async () => {
    applyAttachmentDownloadSession(signerThrows)

    expect(snapshotUrlOf(await linkAt({ entry: reportReply(), needle: 'report' }))).toEqual(
      viewerOf({ uploadId: 'up_report', name: 'report.md', source: capturedDestination }),
    )
  })

  it('opens the viewer when clicked', async () => {
    applyAttachmentDownloadSession(signerThrows)

    const opened = await clicked({ entry: reportReply(), needle: 'report' })

    expect(opened.opened.map(snapshotUrlOf)).toEqual([
      viewerOf({ uploadId: 'up_report', name: 'report.md', source: capturedDestination }),
    ])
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
      sessionId: SESSION,
      downloadUpload: async () => ({ found: false }),
    })

    const mount = await mountedModelSaid(
      reply({ text: `one [alpha](file:///tmp/alpha.md)`, attachments: [alpha] }),
    )
    try {
      expect(snapshotUrlOf(mount.linkAt('alpha'))).toEqual(
        viewerOf({ uploadId: 'up_alpha', name: 'report.md', source: 'file:///tmp/alpha.md' }),
      )

      await mount.show(reply({ text: `two [beta](file:///tmp/beta.md)`, attachments: [beta] }))
      expect(snapshotUrlOf(mount.linkAt('beta'))).toEqual(
        viewerOf({ uploadId: 'up_beta', name: 'report.md', source: 'file:///tmp/beta.md' }),
      )
    } finally {
      await mount.close()
    }
  })
})

const entitySession = {
  sessionId: SESSION,
  downloadUpload: async (): Promise<{ found: boolean; downloadUrl?: string | undefined }> => ({
    found: false,
  }),
}

describe('a captured destination carrying a character reference', () => {
  it('opens the viewer URL for a named entity', async () => {
    applyAttachmentDownloadSession(entitySession)
    const entry = entityReply({ link: '[report](file:///tmp/a&amp;b.md)' })
    expect(snapshotUrlOf(await linkAt({ entry, needle: 'report' }))).toEqual(
      viewerOf({ uploadId: 'up_entity', name: 'a&b.md', source: 'file:///tmp/a&b.md' }),
    )
  })

  it('opens the viewer URL for a numeric entity', async () => {
    applyAttachmentDownloadSession(entitySession)
    const entry = entityReply({ link: '[report](file:///tmp/a&#38;b.md)' })
    expect(snapshotUrlOf(await linkAt({ entry, needle: 'report' }))).toEqual(
      viewerOf({ uploadId: 'up_entity', name: 'a&b.md', source: 'file:///tmp/a&b.md' }),
    )
  })

  it('opens the viewer URL for a backslash-escaped entity literal', async () => {
    applyAttachmentDownloadSession(entitySession)
    const entry = entityReply({
      link: '[report](file:///tmp/a\\&amp;b.md)',
      attachment: escapedReport,
    })
    expect(snapshotUrlOf(await linkAt({ entry, needle: 'report' }))).toEqual(
      viewerOf({ uploadId: 'up_escaped', name: 'a&amp;b.md', source: 'file:///tmp/a&amp;b.md' }),
    )
  })

  it('opens the viewer URL through a reference definition', async () => {
    applyAttachmentDownloadSession(entitySession)
    const entry = reply({
      text: 'the [report][doc]\n\n[doc]: file:///tmp/a&amp;b.md',
      attachments: [entityReport],
    })
    expect(snapshotUrlOf(await linkAt({ entry, needle: 'report' }))).toEqual(
      viewerOf({ uploadId: 'up_entity', name: 'a&b.md', source: 'file:///tmp/a&b.md' }),
    )
  })

  it('is the viewer URL while the signer holds', async () => {
    applyAttachmentDownloadSession(signerPending)
    const entry = entityReply({ link: '[report](file:///tmp/a&amp;b.md)' })
    expect(snapshotUrlOf(await linkAt({ entry, needle: 'report' }))).toEqual(
      viewerOf({ uploadId: 'up_entity', name: 'a&b.md', source: 'file:///tmp/a&b.md' }),
    )
  })

  it('opens the viewer when the signer rejected it', async () => {
    applyAttachmentDownloadSession(signerThrows)
    const entry = entityReply({ link: '[report](file:///tmp/a&amp;b.md)' })
    const opened = await clicked({ entry, needle: 'report' })
    expect(opened.opened.map(snapshotUrlOf)).toEqual([
      viewerOf({ uploadId: 'up_entity', name: 'a&b.md', source: 'file:///tmp/a&b.md' }),
    ])
  })
})

describe('attachmentSourcesOf', () => {
  it('keeps an upload that carries a Markdown destination', () => {
    expect(attachmentSourcesOf([log])).toMatchObject([
      {
        source: destination,
        remote: { kind: 'snapshot', snapshot: { uploadId: 'up_1', name: 'build.log' } },
      },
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
