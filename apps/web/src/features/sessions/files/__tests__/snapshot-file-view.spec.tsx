import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { paneValueFixture } from '../../panel/__tests__/fixture'
import { ESessionFileKind, type SessionFileTarget } from '../../panel/context-viewer-state'
import { SessionPaneProvider } from '../../panel/pane-value'

const realApiClient = { ...(await import('@/lib/api-client')) }

const preview = mock(async () => ({
  file: {
    type: 'text' as const,
    path: 'reports/report.md',
    content: '# Report\n\nBody text',
    truncated: false,
    bytes: 20,
  },
  pathname: 'composer-uploads/u-1/report.md',
}))
const download = mock(async () => ({
  found: true as const,
  downloadUrl: 'https://files.example/signed-report.md',
  size: 20,
}))

mock.module('@/lib/api-client', () => ({
  api: { composerUploads: { preview: { query: preview }, download: { mutate: download } } },
  cloudCall: (promise: Promise<unknown>) => promise,
}))

const { SnapshotFileView } = await import('../snapshot-file-view')

const openedUrls: string[] = []
const realOpen = globalThis.open

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
  mock.module('@/lib/api-client', () => realApiClient)
})

afterEach(() => {
  preview.mockClear()
  download.mockClear()
  openedUrls.length = 0
  globalThis.open = realOpen
})

const mountSnapshot = async (args: {
  snapshot: { uploadId: string; name: string; source?: string }
  readOnly?: boolean
  opened?: SessionFileTarget[]
}) => {
  const value = paneValueFixture({
    readOnly: args.readOnly,
    fileViewer: {
      target: undefined,
      path: undefined,
      open: (target) => args.opened?.push(target),
      view: () => undefined,
      toggle: () => undefined,
      close: () => undefined,
    },
  })
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <SessionPaneProvider value={value}>
          <SnapshotFileView
            sessionId={value.sessionId}
            snapshot={args.snapshot}
            onClose={() => undefined}
          />
        </SessionPaneProvider>
      </QueryClientProvider>,
    ),
  )
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10))
  })
  return { host, unmount: () => act(async () => root.unmount()) }
}

const buttonByLabel = (host: HTMLElement, label: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === label)

describe('SnapshotFileView', () => {
  it('reads the saved upload and renders it as markdown by default', async () => {
    const { host, unmount } = await mountSnapshot({
      snapshot: { uploadId: 'u-1', name: 'report.md' },
    })

    expect(preview).toHaveBeenCalledWith({ uploadId: 'u-1', name: 'report.md' })
    expect(host.textContent).toContain('Body text')
    expect(host.textContent).toContain('report.md')
    expect(host.querySelector('[data-snapshot-saved]')).not.toBeNull()
    expect(buttonByLabel(host, 'Download saved version')).toBeDefined()
    await unmount()
  })

  it('downloads the full saved copy through a fresh download call', async () => {
    globalThis.open = ((url?: string) => {
      if (url !== undefined && url !== '') openedUrls.push(url)
      return null
    }) as typeof globalThis.open
    const { host, unmount } = await mountSnapshot({
      snapshot: { uploadId: 'u-1', name: 'report.md' },
    })

    await act(async () => {
      buttonByLabel(host, 'Download saved version')?.click()
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })

    expect(download).toHaveBeenCalledWith({
      threadId: 'ses-1',
      pathname: 'composer-uploads/u-1/report.md',
      forceDownload: true,
    })
    expect(openedUrls).toEqual(['https://files.example/signed-report.md'])
    await unmount()
  })

  it('opens the live file when the snapshot carries a same-session source', async () => {
    const opened: SessionFileTarget[] = []
    const { host, unmount } = await mountSnapshot({
      snapshot: { uploadId: 'u-1', name: 'plan.md', source: '/atlas/home/context/plan.md' },
      opened,
    })

    await act(async () => {
      ;[...host.querySelectorAll('button')]
        .find((button) => button.textContent === 'Open latest')
        ?.click()
    })

    expect(opened).toEqual([{ kind: ESessionFileKind.Context, path: 'plan.md' }])
    await unmount()
  })

  it('does not offer the live file when the view is read only', async () => {
    const { host, unmount } = await mountSnapshot({
      snapshot: { uploadId: 'u-1', name: 'plan.md', source: '/atlas/home/context/plan.md' },
      readOnly: true,
    })

    const latest = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === 'Open latest',
    )
    expect(latest).toBeUndefined()
    await unmount()
  })

  it('renders a binary snapshot without a view toggle', async () => {
    preview.mockImplementationOnce(async () => ({
      file: {
        type: 'binary' as const,
        path: 'build/app.zip',
        mime: 'application/zip',
        bytes: 4096,
        url: 'https://files.example/app.zip',
        downloadUrl: 'https://files.example/app.zip?download',
      },
      pathname: 'composer-uploads/u-1/app.zip',
    }))
    const { host, unmount } = await mountSnapshot({
      snapshot: { uploadId: 'u-1', name: 'app.zip' },
    })

    expect(host.textContent).toContain('No preview for this file')
    expect(host.querySelector('[aria-label="View"]')).toBeNull()
    expect(buttonByLabel(host, 'Download saved version')).toBeDefined()
    await unmount()
  })

  it('offers a retry and the live file when the saved copy is unavailable', async () => {
    preview.mockImplementationOnce(async () => {
      throw new Error('gone')
    })
    const { host, unmount } = await mountSnapshot({
      snapshot: { uploadId: 'u-1', name: 'plan.md', source: '/atlas/home/context/plan.md' },
    })

    expect(host.textContent).toContain('File unavailable')
    expect(
      [...host.querySelectorAll('button')].some((button) => button.textContent === 'Retry'),
    ).toBe(true)
    expect(
      [...host.querySelectorAll('button')].some((button) => button.textContent === 'Open latest'),
    ).toBe(true)
    await unmount()
  })
})
