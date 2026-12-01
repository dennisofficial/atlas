import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'

let downloads = 0
let firstFails = true

mock.module('@/lib/api-client', () => ({
  cloudCall: async <T,>(promise: Promise<T>) => promise,
  api: {
    composerUploads: {
      download: {
        mutate: () => {
          downloads += 1
          if (firstFails && downloads === 1) return Promise.reject(new Error('expired'))
          return Promise.resolve({ found: true, downloadUrl: 'https://blob.example/fresh.md' })
        },
      },
    },
  },
}))

const { useAttachmentSources } = await import('../use-attachment-views')

const attachment: Attachment = {
  id: 'att_1',
  name: 'report.md',
  mediaType: 'text/markdown',
  size: 1,
  content: { store: EAttachmentStore.Upload, uploadId: 'up_1', pathname: 'reports/report.md' },
}

function Probe() {
  const { query, views } = useAttachmentSources({ sessionId: 'ses_1', attachments: [attachment] })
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

const mount = async () => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    createRoot(container).render(<Probe />)
  })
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
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('useAttachmentSources transport', () => {
  it('moves a failed stored url to ready when the user retries', async () => {
    await mount()

    expect(statusOf()).toBe('failed')
    expect(uriOf()).toBe('')

    await clickRetry()

    expect(downloads).toBe(2)
    expect(statusOf()).toBe('ready')
    expect(uriOf()).toBe('https://blob.example/fresh.md')
  })

  it('resolves a stored url on first load', async () => {
    firstFails = false
    await mount()

    expect(statusOf()).toBe('ready')
    expect(uriOf()).toBe('https://blob.example/fresh.md')
  })
})
