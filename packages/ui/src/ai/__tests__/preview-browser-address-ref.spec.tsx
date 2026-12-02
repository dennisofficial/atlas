import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act, createRef, type ReactNode } from 'react'

import { EViewportKind, PreviewBrowser, type PreviewBrowserTab } from '../preview-browser'

const TABS: PreviewBrowserTab[] = [
  { id: 'a', title: 'Web app', url: 'https://3000-abc1234567.byatlas.dev' },
]

const noop = () => undefined

beforeAll(() => {
  GlobalRegistrator.register()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Object.assign(globalThis, {
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  })
})

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

async function mount(args: {
  addressInputRef?: React.RefObject<HTMLInputElement | null>
  toolbarExtra?: ReactNode
  address?: string
}) {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const render = async (address: string) =>
    act(async () =>
      root.render(
        <PreviewBrowser
          tabs={TABS}
          activeId="a"
          onActivate={noop}
          onClose={noop}
          onOpen={noop}
          address={address}
          canGoBack={false}
          canGoForward={false}
          canReload
          onBack={noop}
          onForward={noop}
          onReload={noop}
          onAddress={noop}
          viewport={{ kind: EViewportKind.Full }}
          onViewportChange={noop}
          addressInputRef={args.addressInputRef}
          toolbarExtra={args.toolbarExtra}
        >
          <div data-stage-child="" />
        </PreviewBrowser>,
      ),
    )
  await render(args.address ?? TABS[0]?.url ?? '')
  return {
    container,
    render,
    input: () => container.querySelector<HTMLInputElement>('input[aria-label="Address"]'),
    unmount: () => act(async () => root.unmount()),
  }
}

describe('the preview browser address ref', () => {
  it('reaches the address input so a host focuses and selects it on request', async () => {
    const addressInputRef = createRef<HTMLInputElement>()
    const { input, unmount } = await mount({ addressInputRef })
    const field = input()
    expect(field).not.toBeNull()
    expect(addressInputRef.current).toBe(field)
    addressInputRef.current?.focus()
    addressInputRef.current?.select()
    expect(document.activeElement).toBe(field)
    expect(field?.selectionEnd).toBe(field?.value.length)
    await unmount()
  })

  it('leaves the address alone on mount and on an address change', async () => {
    const addressInputRef = createRef<HTMLInputElement>()
    const { render, unmount } = await mount({ addressInputRef })
    expect(document.activeElement).not.toBe(addressInputRef.current)
    await render('https://example.com/next')
    expect(document.activeElement).not.toBe(addressInputRef.current)
    expect(addressInputRef.current?.value).toBe('https://example.com/next')
    await unmount()
  })
})

describe('the preview browser toolbar extra', () => {
  it('renders after the toolbar and before the stage', async () => {
    const { container, unmount } = await mount({
      toolbarExtra: <div data-find-bar="" />,
    })
    const extra = container.querySelector('[data-find-bar]')
    const toolbar = container.querySelector('form')
    const stage = container.querySelector('[data-stage-child]')
    if (extra === null || toolbar === null || stage === null) throw new Error('missing node')
    expect(toolbar.compareDocumentPosition(extra) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(extra.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await unmount()
  })
})
