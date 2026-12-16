import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Attachment } from '@dltech/atlas-core'
import { emptyFileViewer, paneValueFixture } from '../../../sessions/panel/__tests__/fixture'
import type { SessionFileTarget } from '../../../sessions/panel/context-viewer-state'
import { SessionPaneProvider } from '../../../sessions/panel/pane-value'
import { CapturedSourcesProvider } from '../captured-sources'
import { LiveFileFallbackProvider } from '../live-file-fallback'
import { TranscriptMarkdown } from '../transcript-markdown'

const uploadId = 'e5c4cb77-a0e6-59f1-a85b-2dcbf9bf02ea'
const source = '/atlas/home/context/artifacts/practice-configuration-after-call.md'
const name = 'practice-configuration-after-call.md'
const attachment: Attachment = {
  id: uploadId,
  name,
  mediaType: 'text/markdown',
  size: 18,
  source,
  reference: true,
  content: { store: 'upload', uploadId, pathname: `composer-uploads/owner/${uploadId}/${name}` },
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})
afterAll(unregisterDom)

const renderLink = async (args: { allowLive: boolean; href?: string }) => {
  const open = mock((_target: SessionFileTarget) => undefined)
  const download = mock(() => {})
  const pane = paneValueFixture({ fileViewer: emptyFileViewer({ open }) })
  const container = document.createElement('div')
  const root = createRoot(container)
  await act(async () => {
    root.render(
      <SessionPaneProvider value={pane}>
        <LiveFileFallbackProvider allow={args.allowLive}>
          <CapturedSourcesProvider
            attachments={[attachment]}
            views={args.href ? [{ id: uploadId, name, href: args.href, onActivate: download }] : []}
          >
            <TranscriptMarkdown>{`[Read the revised scope and implementation plan](${source})`}</TranscriptMarkdown>
          </CapturedSourcesProvider>
        </LiveFileFallbackProvider>
      </SessionPaneProvider>,
    )
  })
  const link = container.querySelector('a')
  if (!link) throw new Error('expected a snapshot link')
  return { link, open, download, unmount: () => act(() => root.unmount()) }
}

describe('transcript snapshot links', () => {
  it('copies the Atlas link and opens the saved version instead of downloading', async () => {
    const { link, open, download, unmount } = await renderLink({
      allowLive: true,
      href: 'https://blob.example/report.md?sig=expired',
    })
    const url = new URL(link.href)
    expect(url.origin + url.pathname).toBe('https://byatlas.io/sessions/ses-1')
    expect(url.searchParams.get('snapshot')).toBe(uploadId)
    expect(url.searchParams.get('source')).toBe(source)
    expect(url.searchParams.has('sig')).toBe(false)
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    await act(async () => {
      link.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(true)
    expect(open).toHaveBeenCalledWith({ kind: 'snapshot', snapshot: { uploadId, name, source } })
    expect(download).not.toHaveBeenCalled()
    await unmount()
  })

  it('supports a new tab before any URL is signed, without exposing a detached source', async () => {
    const { link, open, unmount } = await renderLink({ allowLive: false })
    expect(new URL(link.href).searchParams.has('source')).toBe(false)
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true })
    await act(async () => {
      link.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(false)
    expect(open).not.toHaveBeenCalled()
    await unmount()
  })
})
