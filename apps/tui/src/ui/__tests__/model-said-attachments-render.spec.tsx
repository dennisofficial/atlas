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
  shown,
  signerPending,
  signerThrows,
  tallyOf,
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

    const mount = await mountedModelSaid(
      reply({ text: `one [alpha](file:///tmp/alpha.md)`, attachments: [alpha] }),
    )
    try {
      expect(mount.linkAt('alpha')).toBe('https://blob/alpha.md')

      await mount.show(reply({ text: `two [beta](file:///tmp/beta.md)`, attachments: [beta] }))
      expect(mount.linkAt('beta')).toBeNull()
    } finally {
      await mount.close()
    }
  })
})

const BLOB = 'https://blob/a&b.md'

const entitySession = {
  sessionId: 'session-1',
  downloadUpload: async (): Promise<{ found: boolean; downloadUrl?: string | undefined }> => ({
    found: true,
    downloadUrl: BLOB,
  }),
}

describe('a captured destination carrying a character reference', () => {
  it('opens the stored URL for a named entity', async () => {
    applyAttachmentDownloadSession(entitySession)
    const entry = entityReply({ link: '[report](file:///tmp/a&amp;b.md)' })
    expect(await linkAt({ entry, needle: 'report' })).toBe(BLOB)
  })

  it('opens the stored URL for a numeric entity', async () => {
    applyAttachmentDownloadSession(entitySession)
    const entry = entityReply({ link: '[report](file:///tmp/a&#38;b.md)' })
    expect(await linkAt({ entry, needle: 'report' })).toBe(BLOB)
  })

  it('opens the stored URL for a backslash-escaped entity literal', async () => {
    applyAttachmentDownloadSession(entitySession)
    const entry = entityReply({
      link: '[report](file:///tmp/a\\&amp;b.md)',
      attachment: escapedReport,
    })
    expect(await linkAt({ entry, needle: 'report' })).toBe(BLOB)
  })

  it('opens the stored URL through a reference definition', async () => {
    applyAttachmentDownloadSession(entitySession)
    const entry = reply({
      text: 'the [report][doc]\n\n[doc]: file:///tmp/a&amp;b.md',
      attachments: [entityReport],
    })
    expect(await linkAt({ entry, needle: 'report' })).toBe(BLOB)
  })

  it('is not a link while the signer is pending', async () => {
    applyAttachmentDownloadSession(signerPending)
    const entry = entityReply({ link: '[report](file:///tmp/a&amp;b.md)' })
    expect(await linkAt({ entry, needle: 'report' })).toBeNull()
  })

  it('opens no local target when the signer rejected it', async () => {
    applyAttachmentDownloadSession(signerThrows)
    const entry = entityReply({ link: '[report](file:///tmp/a&amp;b.md)' })
    expect(await clicked({ entry, needle: 'report' })).toEqual({ opened: [], openedFiles: [] })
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
