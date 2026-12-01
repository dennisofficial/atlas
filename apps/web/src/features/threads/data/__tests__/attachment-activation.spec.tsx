import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { EAttachmentStore, type Attachment } from '@dltech/atlas-core'
import { MessageAttachments } from '@dltech/atlas-ui/ai/message-images'

import { attachmentActivationOf } from '../attachment-activation'
import { attachmentViewsOf } from '../attachment-views'
import { openFreshUrl } from '../open-fresh-url'

const PREVIEW_URL = 'https://blob/report.pdf?expires=preview'
const FRESH_URL = 'https://blob/report.pdf?expires=fresh'

const report: Attachment = {
  id: 'upload-2',
  name: 'report.pdf',
  mediaType: 'application/pdf',
  size: 2048,
  content: {
    store: EAttachmentStore.Upload,
    uploadId: 'up-2',
    pathname: 'composer-uploads/report.pdf',
  },
}

const shot: Attachment = {
  id: 'upload-1',
  name: 'shot.png',
  mediaType: 'image/png',
  size: 4096,
  content: {
    store: EAttachmentStore.Upload,
    uploadId: 'up-1',
    pathname: 'composer-uploads/shot.png',
  },
}

let navigated: string[] = []
let closed = 0
let realOpen: typeof window.open

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  realOpen = window.open
  window.open = (() =>
    ({
      opener: {},
      location: {
        replace: (url: string) => {
          navigated.push(url)
        },
      },
      close: () => {
        closed += 1
      },
    }) as unknown) as typeof window.open
})

afterAll(async () => {
  window.open = realOpen
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
  navigated = []
  closed = 0
})

const mount = async (element: React.ReactElement) => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(element)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const viewsWithStalePreview = (resolve: (pathname: string) => Promise<string | undefined>) => {
  const urls = new Map([['upload:composer-uploads/report.pdf', PREVIEW_URL]])
  return attachmentViewsOf({ attachments: [report], urls }).map((view) => {
    const onActivate = attachmentActivationOf({ attachment: report, resolve })
    return onActivate === undefined ? view : { ...view, onActivate }
  })
}

describe('a stored upload file card', () => {
  it('downloads a new URL on click and opens that instead of the preview URL', async () => {
    const pathnames: string[] = []
    const views = viewsWithStalePreview(async (pathname) => {
      pathnames.push(pathname)
      return FRESH_URL
    })
    await mount(<MessageAttachments attachments={views} />)

    const card = document.querySelector('[data-slot="message-file"]')
    expect(card?.tagName).toBe('BUTTON')
    expect(card?.getAttribute('aria-label')).toBe('Open report.pdf')

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(navigated).toEqual([])

    await act(async () => {
      card?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(pathnames).toEqual(['composer-uploads/report.pdf'])
    expect(navigated).toEqual([FRESH_URL])
    expect(navigated).not.toContain(PREVIEW_URL)
  })

  it('never opens the stale URL when the fresh download fails', async () => {
    const views = viewsWithStalePreview(async () => {
      throw new Error('expired')
    })
    await mount(<MessageAttachments attachments={views} />)

    await act(async () => {
      document
        .querySelector('[data-slot="message-file"]')
        ?.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(navigated).toEqual([])
    expect(closed).toBe(1)
  })

  it('keeps an image attachment on its preview source and never re-downloads it', async () => {
    const previews = attachmentViewsOf({
      attachments: [shot],
      urls: new Map([['upload:composer-uploads/shot.png', PREVIEW_URL]]),
    })
    const activation = attachmentActivationOf({ attachment: shot, resolve: async () => FRESH_URL })
    expect(activation).toBeUndefined()
    expect(previews).toEqual([{ id: 'upload-1', name: 'shot.png', src: PREVIEW_URL }])
  })
})

describe('openFreshUrl', () => {
  it('reserves the browser tab before the download resolves', () => {
    let reservations = 0
    let release: (url: string) => void = () => {}
    openFreshUrl({
      reserve: () => {
        reservations += 1
        return { navigate: () => undefined, close: () => undefined }
      },
      resolve: () =>
        new Promise<string>((resolve) => {
          release = resolve
        }),
    })

    expect(reservations).toBe(1)
    release(FRESH_URL)
  })
})
