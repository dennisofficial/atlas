import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'

import type { PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'

import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

import { emptyFileViewer, paneValueFixture } from '../../../sessions/panel/__tests__/fixture'
import type { SessionFileTarget } from '../../../sessions/panel/context-viewer-state'
import { SessionPaneProvider, type SessionPaneValue } from '../../../sessions/panel/pane-value'
import { EMPTY_PREVIEWS, type PreviewsState } from '../../data/use-previews'
import { PreviewsProvider } from '../../panel/previews-context'
import { TranscriptMarkdown } from '../transcript-markdown'

const CONTEXT_IMAGE = '/atlas/home/context/artifacts/diff-single-header-desktop.png'

const client = createTestQueryClient()

const WEB_PORT: PreviewPort = {
  id: 'service:svc-web',
  port: 4321,
  label: 'web',
  url: 'https://4321-abc.byatlas.dev',
  status: 'live' as PreviewPort['status'],
}

const view = (args: {
  markdown: string
  pane?: SessionPaneValue
  previews?: PreviewsState
}): ReactElement => {
  const markdown = <TranscriptMarkdown>{args.markdown}</TranscriptMarkdown>
  return (
    <TestQueryProvider client={client}>
      <PreviewsProvider value={args.previews ?? EMPTY_PREVIEWS}>
        {args.pane === undefined ? (
          markdown
        ) : (
          <SessionPaneProvider value={args.pane}>{markdown}</SessionPaneProvider>
        )}
      </PreviewsProvider>
    </TestQueryProvider>
  )
}

const mount = async (element: ReactElement) => {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const render = (next: ReactElement) =>
    act(async () => {
      root.render(next)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  await render(element)
  return { container, render }
}

const click = async (element: Element | null): Promise<boolean> => {
  let propagated = true
  await act(async () => {
    propagated =
      element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) ?? true
  })
  return propagated
}

const paneWith = (open: (target: SessionFileTarget) => void) =>
  paneValueFixture({ fileViewer: emptyFileViewer({ open }) })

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

describe('TranscriptMarkdown links', () => {
  it('opens the authored context image link in the session file viewer', async () => {
    const open = mock((_target: SessionFileTarget) => undefined)
    const { container } = await mount(
      view({ markdown: `See [the screenshot](${CONTEXT_IMAGE}).`, pane: paneWith(open) }),
    )

    expect(await click(container.querySelector('[data-slot="local-file-live"] button'))).toBe(false)

    expect(open).toHaveBeenCalledWith({
      kind: 'context',
      path: 'artifacts/diff-single-header-desktop.png',
    })
  })

  it('keeps the preview route for an external link and leaves a fragment alone', async () => {
    const open = mock((_target: SessionFileTarget) => undefined)
    const openUrl = mock((_url: string) => undefined)
    const { container } = await mount(
      view({
        markdown: '[docs](https://example.com/a) and [top](#top)',
        pane: paneWith(open),
        previews: { ports: [], loaded: true, openUrl },
      }),
    )
    const links = [...container.querySelectorAll('a')]
    expect(links).toHaveLength(2)

    expect(await click(links[0] ?? null)).toBe(false)
    expect(openUrl).toHaveBeenCalledWith('https://example.com/a')
    expect(await click(links[1] ?? null)).toBe(true)
    expect(open).not.toHaveBeenCalled()
  })

  it('routes a loopback preview link to the preview pane instead of the file viewer', async () => {
    const open = mock((_target: SessionFileTarget) => undefined)
    const openUrl = mock((_url: string) => undefined)
    const { container } = await mount(
      view({
        markdown: '[dev server](http://localhost:4321/notes)',
        pane: paneWith(open),
        previews: { ports: [WEB_PORT], loaded: true, openUrl },
      }),
    )

    expect(await click(container.querySelector('a'))).toBe(false)

    expect(openUrl).toHaveBeenCalledWith('https://4321-abc.byatlas.dev/notes')
    expect(open).not.toHaveBeenCalled()
  })

  it('opens with the file viewer a rerender supplies', async () => {
    const first = mock((_target: SessionFileTarget) => undefined)
    const second = mock((_target: SessionFileTarget) => undefined)
    const markdown = `See [the screenshot](${CONTEXT_IMAGE}).`
    const { container, render } = await mount(view({ markdown, pane: paneWith(first) }))

    await render(view({ markdown, pane: paneWith(second) }))
    await click(container.querySelector('[data-slot="local-file-live"] button'))

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith({
      kind: 'context',
      path: 'artifacts/diff-single-header-desktop.png',
    })
  })

  it('renders outside a session pane without a viewer', async () => {
    const { container } = await mount(view({ markdown: `See [the screenshot](${CONTEXT_IMAGE}).` }))

    expect(await click(container.querySelector('a'))).toBe(true)
  })
})
