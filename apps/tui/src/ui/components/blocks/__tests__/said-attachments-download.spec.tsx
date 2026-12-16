import { afterEach, describe, expect, test } from 'bun:test'
import { testRender } from '@opentui/react/test-utils'
import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import { applyAttachmentDownloadSession } from '../../../attachment-download-store'
import { SaidAttachments } from '../said-attachments'

const storedReport: Attachment = {
  id: 'upload:0',
  name: 'report.pdf',
  mediaType: 'application/pdf',
  size: 2048,
  content: {
    store: EAttachmentStore.Upload,
    uploadId: 'up-1',
    pathname: 'composer-uploads/report.pdf',
  },
}

const capturedLog: Attachment = {
  id: 'upload:1',
  name: 'build.log',
  mediaType: 'text/plain',
  size: 24,
  source: 'file:///atlas/home/context/artifacts/build.log',
  reference: true,
  content: { store: EAttachmentStore.Upload, uploadId: 'up-2', pathname: 'a/build.log' },
}

const storedShot: Attachment = {
  id: 'media:0',
  name: 'chart.png',
  mediaType: 'image/png',
  size: 4096,
  source: '/atlas/home/chart.png',
  reference: true,
  content: { store: EAttachmentStore.Media, hash: 'a'.repeat(64) },
}

afterEach(() => applyAttachmentDownloadSession(undefined))

const clickAttachment = async (args: {
  attachments: readonly Attachment[]
  allowLive?: boolean
  needle: string
  opened: string[]
}): Promise<void> => {
  const { renderOnce, flush, captureCharFrame, mockMouse, renderer } = await testRender(
    <SaidAttachments
      attachments={args.attachments}
      {...(args.allowLive === undefined ? {} : { allowLive: args.allowLive })}
      onOpenUrl={(url) => {
        args.opened.push(url)
      }}
    />,
    { width: 60, height: 10 },
  )
  await renderOnce()
  const lines = captureCharFrame().split('\n')
  const row = lines.findIndex((line) => line.includes(args.needle))
  await mockMouse.click((lines[row]?.indexOf(args.needle) ?? 0) + 1, row)
  await flush()
  await Bun.sleep(5)
  await flush()
  renderer.destroy()
}

describe('opening a captured reference from the transcript', () => {
  const openedViewerOf = (url: string | undefined): Record<string, string | null> => {
    const parsed = new URL(url ?? '')
    return {
      session: /^\/sessions\/([^/]+)$/.exec(parsed.pathname)?.[1] ?? '',
      snapshot: parsed.searchParams.get('snapshot'),
      name: parsed.searchParams.get('name'),
      source: parsed.searchParams.get('source'),
    }
  }

  test('opens the viewer URL of the snapshot in the current session', async () => {
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async () => ({ found: true, downloadUrl: 'https://blob/build.log' }),
    })
    const opened: string[] = []
    await clickAttachment({
      attachments: [capturedLog],
      needle: 'build.log',
      opened,
      allowLive: true,
    })
    expect(openedViewerOf(opened[0])).toEqual({
      session: 'session-1',
      snapshot: 'up-2',
      name: 'build.log',
      source: 'file:///atlas/home/context/artifacts/build.log',
    })
  })

  test('carries no live source for a file another session captured', async () => {
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async () => ({ found: true, downloadUrl: 'https://blob/build.log' }),
    })
    const opened: string[] = []
    await clickAttachment({ attachments: [capturedLog], needle: 'build.log', opened })
    expect(openedViewerOf(opened[0])).toEqual({
      session: 'session-1',
      snapshot: 'up-2',
      name: 'build.log',
      source: null,
    })
  })
})

describe('opening a stored attachment from the transcript', () => {
  test('a click downloads the session upload URL and opens it', async () => {
    const asked: { threadId: string; pathname: string }[] = []
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async (input) => {
        asked.push(input)
        return { found: true, downloadUrl: 'https://blob/report.pdf' }
      },
    })
    const opened: string[] = []
    await clickAttachment({ attachments: [storedReport], needle: 'report.pdf', opened })
    expect(asked).toEqual([{ threadId: 'session-1', pathname: 'composer-uploads/report.pdf' }])
    expect(opened).toEqual(['https://blob/report.pdf'])
  })

  test('a file the download cannot find opens nothing', async () => {
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async () => ({ found: false }),
    })
    const opened: string[] = []
    await clickAttachment({ attachments: [storedReport], needle: 'report.pdf', opened })
    expect(opened).toEqual([])
  })

  test('a click on a media chip opens its signed URL, never the sandbox path', async () => {
    const asked: { sessionId: string; hash: string }[] = []
    const downloads: { pathname: string }[] = []
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async (input) => {
        downloads.push(input)
        return { found: false }
      },
      mediaUrl: async (input) => {
        asked.push(input)
        return { url: 'https://blob/chart.png' }
      },
    })
    const opened: string[] = []
    await clickAttachment({ attachments: [storedShot], needle: 'chart.png', opened })
    expect(asked).toEqual([{ sessionId: 'session-1', hash: 'a'.repeat(64) }])
    expect(downloads).toEqual([])
    expect(opened).toEqual(['https://blob/chart.png'])
  })

  test('a media URL that fails to resolve opens nothing and stops the click', async () => {
    applyAttachmentDownloadSession({
      sessionId: 'session-1',
      downloadUpload: async () => ({ found: false }),
      mediaUrl: async () => {
        throw new Error('expired link')
      },
    })
    const opened: string[] = []
    await clickAttachment({ attachments: [storedShot], needle: 'chart.png', opened })
    expect(opened).toEqual([])
  })
})
