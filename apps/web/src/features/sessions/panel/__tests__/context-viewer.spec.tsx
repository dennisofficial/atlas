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

type Controls = { view: (path: string) => void }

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
  const controls: Controls = { view: () => undefined }
  function Host() {
    const viewer = useContextViewer(value.sessionId)
    controls.view = viewer.view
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
  return { container, view }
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

  it('closes from the close button', async () => {
    const { container, view } = await mountViewer()
    await view('plan.md')

    await act(async () => {
      container
        .querySelector('[aria-label="Close file"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })

    expect(container.querySelector('[data-session-context-viewer]')).toBeNull()
  })

  it('closes on Escape', async () => {
    const { container, view } = await mountViewer()
    await view('plan.md')

    await act(async () => {
      container
        .querySelector('[aria-label="Close file"]')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })

    expect(container.querySelector('[data-session-context-viewer]')).toBeNull()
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
