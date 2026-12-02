import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import type { Attachment } from '@dltech/atlas-core'

import { CapturedSourcesProvider } from '../captured-sources'
import { TranscriptLocalFile } from '../transcript-local-file'

const STALE = 'https://blob.example/report.md?sig=stale'

const attachment: Attachment = {
  id: 'att_1',
  name: 'report.md',
  mediaType: 'text/markdown',
  size: 1,
  source: 'file:///tmp/report.md',
  content: { store: 'upload', uploadId: 'up_1', pathname: 'reports/report.md' },
}

const renderFile = (args: { onActivate?: () => void }) => (
  <CapturedSourcesProvider
    attachments={[attachment]}
    views={[
      {
        id: 'att_1',
        name: 'report.md',
        href: STALE,
        ...(args.onActivate === undefined ? {} : { onActivate: args.onActivate }),
      },
    ]}
  >
    <TranscriptLocalFile path="file:///tmp/report.md">the report</TranscriptLocalFile>
  </CapturedSourcesProvider>
)

const mount = async (element: React.ReactElement): Promise<Element> => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    createRoot(container).render(element)
  })
  const link = container.querySelector('[data-slot="local-file-captured"]')
  if (link === null) throw new Error('no captured file link')
  return link
}

const click = async (element: Element, init: MouseEventInit = {}): Promise<MouseEvent> => {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init })
  await act(async () => {
    element.dispatchEvent(event)
  })
  return event
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('TranscriptLocalFile activation', () => {
  it('activates the stored file and holds the stale href on a primary click', async () => {
    let activated = 0
    const link = await mount(renderFile({ onActivate: () => (activated += 1) }))

    const event = await click(link)

    expect(activated).toBe(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('keeps a modifier click to the browser', async () => {
    let activated = 0
    const link = await mount(renderFile({ onActivate: () => (activated += 1) }))

    const event = await click(link, { metaKey: true, ctrlKey: true })

    expect(activated).toBe(0)
    expect(event.defaultPrevented).toBe(false)
  })

  it('falls back to the stored href when the view has no activation', async () => {
    const link = await mount(renderFile({}))

    const event = await click(link)

    expect(event.defaultPrevented).toBe(false)
    expect(link.getAttribute('href')).toBe(STALE)
  })
})
