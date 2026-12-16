import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

import { useAttachmentSources } from '../use-attachment-views'

const FRESH_URL = 'https://blob.example/fresh.md'
const originalFetch = globalThis.fetch

let downloads = 0
let firstFails = true
let root: Root | null = null
let container: HTMLDivElement | null = null

const stubFetch = (): typeof fetch =>
  Object.assign(
    async (): Promise<Response> => {
      downloads += 1
      if (firstFails && downloads === 1) throw new Error('expired')
      return Response.json({ result: { data: { found: true, downloadUrl: FRESH_URL } } })
    },
    { preconnect: originalFetch.preconnect },
  )

const attachment: Attachment = {
  id: 'att_1',
  name: 'report.md',
  mediaType: 'text/markdown',
  size: 1,
  content: { store: EAttachmentStore.Upload, uploadId: 'up_1', pathname: 'reports/report.md' },
}

function Probe({ captured, viewer }: { captured: boolean; viewer: boolean }) {
  const { query, views } = useAttachmentSources({
    sessionId: 'ses_1',
    attachments: [captured ? { ...attachment, source: 'report.md', reference: true } : attachment],
    renderSnapshotLinks: viewer,
  })
  return (
    <div>
      <span data-status={query.statusOf(attachment)} />
      <span data-uri={views[0]?.href ?? ''} />
      <button type="button" onClick={() => query.retry(attachment)}>
        retry
      </button>
    </div>
  )
}

const flush = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)))

const mount = async ({ captured = false, viewer = true } = {}) => {
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const mounted = root
  await act(async () => mounted.render(<Probe captured={captured} viewer={viewer} />))
  await flush()
}

const statusOf = () => document.body.querySelector('[data-status]')?.getAttribute('data-status')
const uriOf = () => document.body.querySelector('[data-uri]')?.getAttribute('data-uri')

const clickRetry = async () => {
  const button = document.body.querySelector('button')
  await act(async () => {
    button?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await flush()
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

beforeEach(() => {
  downloads = 0
  firstFails = true
  globalThis.fetch = stubFetch()
})

afterEach(async () => {
  const mounted = root
  root = null
  if (mounted !== null) await act(async () => mounted.unmount())
  container?.remove()
  container = null
  document.body.innerHTML = ''
  globalThis.fetch = originalFetch
})

afterAll(async () => {
  await unregisterDom()
})

describe('useAttachmentSources transport', () => {
  it('does not sign a download just to display a saved file link', async () => {
    await mount({ captured: true })
    expect(downloads).toBe(0)
    expect(uriOf()).toBe('')
  })

  it('keeps the stored URL available without a session viewer', async () => {
    firstFails = false
    await mount({ captured: true, viewer: false })
    expect(uriOf()).toBe(FRESH_URL)
  })

  it('moves a failed stored url to ready when the user retries', async () => {
    await mount()

    expect(statusOf()).toBe('failed')
    expect(uriOf()).toBe('')

    await clickRetry()

    expect(downloads).toBe(2)
    expect(statusOf()).toBe('ready')
    expect(uriOf()).toBe(FRESH_URL)
  })

  it('resolves a stored url on first load', async () => {
    firstFails = false
    await mount()

    expect(statusOf()).toBe('ready')
    expect(uriOf()).toBe(FRESH_URL)
  })
})
