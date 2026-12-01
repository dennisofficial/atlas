import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

import { contextFileKey } from '../../data/context-files'
import { SessionContextViewer } from '../context-viewer'
import { useContextViewer } from '../context-viewer-state'
import { SessionPaneProvider } from '../pane-value'
import { paneValueFixture } from './fixture'

const mounted: Array<() => void> = []

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

beforeEach(() => window.localStorage.clear())

afterEach(async () => {
  for (const unmount of mounted.splice(0)) await act(async () => unmount())
  window.localStorage.clear()
})

const PATHS = ['plan.md', 'docs/notes.md', 'heading.md']

type Controls = { view: (path: string) => void; toggle: (path: string) => void }

const mountViewer = async (args: { sessionId?: string; shown?: boolean } = {}) => {
  const value = paneValueFixture(args.sessionId === undefined ? {} : { sessionId: args.sessionId })
  const client = createTestQueryClient()
  for (const path of PATHS) {
    client.setQueryData(contextFileKey({ sessionId: value.sessionId, path }), {
      file: {
        type: 'text',
        path,
        content: path === 'heading.md' ? '# Big title' : `Body of ${path}`,
        truncated: false,
        bytes: 8,
      },
    })
  }
  client.setQueryData(contextFileKey({ sessionId: value.sessionId, path: 'shot.png' }), {
    file: {
      type: 'image',
      path: 'shot.png',
      mime: 'image/png',
      bytes: 2048,
      url: 'https://signed.test/shot',
      downloadUrl: 'https://signed.test/shot-download',
    },
  })
  const controls: Controls = { view: () => undefined, toggle: () => undefined }
  function Host() {
    const viewer = useContextViewer(value.sessionId)
    controls.view = viewer.view
    controls.toggle = viewer.toggle
    return (
      <SessionContextViewer
        sessionId={value.sessionId}
        path={viewer.path}
        shown={args.shown ?? true}
        onClose={viewer.close}
      />
    )
  }
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  mounted.push(() => {
    root.unmount()
    container.remove()
  })
  await act(async () =>
    root.render(
      <TestQueryProvider client={client}>
        <SessionPaneProvider value={value}>
          <Host />
        </SessionPaneProvider>
      </TestQueryProvider>,
    ),
  )
  const view = (path: string) => act(async () => controls.view(path))
  const toggle = (path: string) => act(async () => controls.toggle(path))
  return { container, view, toggle }
}

const viewerOf = (container: HTMLElement) =>
  container.querySelector('[data-session-context-viewer]')

const expectLeavesAfterAnimation = async (container: HTMLElement) => {
  const viewer = viewerOf(container)
  expect(viewer?.hasAttribute('data-leaving')).toBe(true)
  await act(async () => {
    viewer?.dispatchEvent(new Event('animationend', { bubbles: true }))
  })
  expect(viewerOf(container)).toBeNull()
}

const viewed = (container: HTMLElement) =>
  container.querySelector('[data-context-file]')?.getAttribute('data-context-file') ?? null

describe('SessionContextViewer', () => {
  it('shows nothing until a file is viewed', async () => {
    const { container } = await mountViewer()
    expect(container.querySelector('[data-session-context-viewer]')).toBeNull()
  })

  it('shows the viewed file and swaps to the next one in place', async () => {
    const { container, view } = await mountViewer()

    await view('plan.md')
    expect(viewed(container)).toBe('plan.md')
    expect(container.textContent).toContain('Body of plan.md')

    await view('docs/notes.md')
    expect(viewed(container)).toBe('docs/notes.md')
    expect(container.textContent).toContain('Body of docs/notes.md')
  })

  it('renders markdown by default and shows the source on request', async () => {
    const { container, view } = await mountViewer()
    await view('heading.md')

    expect(container.querySelector('h1')?.textContent).toBe('Big title')

    const source = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'Source',
    )
    await act(async () => {
      source?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(container.querySelector('h1')).toBeNull()
    expect(container.textContent).toContain('# Big title')
  })

  it('shows an image centred with zoom controls', async () => {
    const { container, view } = await mountViewer()
    await view('shot.png')

    const stage = container.querySelector('[data-image-zoom-stage]')
    expect(stage?.className).toContain('items-center')
    expect(stage?.className).toContain('justify-center')
    expect(stage?.querySelector('img')?.getAttribute('src')).toBe('https://signed.test/shot')
    expect(container.querySelector('[role="toolbar"][aria-label="Zoom"]')).not.toBeNull()
  })

  it('closes from the close button', async () => {
    const { container, view } = await mountViewer()
    await view('plan.md')

    await act(async () => {
      container
        .querySelector('[aria-label="Close file"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    await expectLeavesAfterAnimation(container)
  })

  it('closes on Escape', async () => {
    const { container, view } = await mountViewer()
    await view('plan.md')

    await act(async () => {
      container
        .querySelector('[aria-label="Close file"]')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    await expectLeavesAfterAnimation(container)
  })

  it('closes when the viewed file is picked again, and switches on another one', async () => {
    const { container, toggle } = await mountViewer()
    await toggle('plan.md')
    await toggle('docs/notes.md')
    expect(viewed(container)).toBe('docs/notes.md')

    await toggle('docs/notes.md')

    await expectLeavesAfterAnimation(container)
  })

  it('keeps showing the leaving file until its exit animation ends', async () => {
    const { container, view, toggle } = await mountViewer()
    await view('plan.md')
    await toggle('plan.md')

    expect(viewed(container)).toBe('plan.md')
    expect(viewerOf(container)?.hasAttribute('data-leaving')).toBe(true)

    await view('docs/notes.md')

    expect(viewerOf(container)?.hasAttribute('data-leaving')).toBe(false)
    expect(viewed(container)).toBe('docs/notes.md')
  })

  it('offers a copy of a text file and a download of a media file in the header', async () => {
    const { container, view } = await mountViewer()
    await view('plan.md')
    expect(container.querySelector('header [aria-label="Copy content"]')).not.toBeNull()
    expect(container.querySelector('header a[download]')).toBeNull()

    await view('shot.png')
    const download = container.querySelector('header a[download]')
    expect(download?.getAttribute('href')).toBe('https://signed.test/shot-download')
    expect(download?.getAttribute('aria-label')).toBe('Download shot.png')
    expect(container.querySelector('header [aria-label="Copy content"]')).toBeNull()
  })

  it('stays hidden while the details card is hidden', async () => {
    const { container, view } = await mountViewer({ shown: false })
    await view('plan.md')
    expect(container.querySelector('[data-session-context-viewer]')).toBeNull()
  })

  it('reopens the viewed file on the next mount of the same session only', async () => {
    const first = await mountViewer({ sessionId: 'ses-a' })
    await first.view('plan.md')
    for (const unmount of mounted.splice(0)) await act(async () => unmount())

    const again = await mountViewer({ sessionId: 'ses-a' })
    expect(viewed(again.container)).toBe('plan.md')

    const other = await mountViewer({ sessionId: 'ses-b' })
    expect(viewed(other.container)).toBeNull()
  })
})
