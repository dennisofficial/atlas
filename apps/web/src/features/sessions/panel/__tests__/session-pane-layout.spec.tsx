import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

import { paneValueFixture } from './fixture'
import { ESessionPaneTab } from '../pane-tab'
import { SessionPaneProvider } from '../pane-value'
import { SessionPaneLayout } from '../session-pane-layout'

const realUseMobile = { ...(await import('@dltech/atlas-ui/hooks/use-mobile')) }

mock.module('@dltech/atlas-ui/hooks/use-mobile', () => ({ useIsMobile: () => true }))

const client = createTestQueryClient()
const roots = new Set<Root>()

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
  mock.module('@dltech/atlas-ui/hooks/use-mobile', () => realUseMobile)
})

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
  document.body.innerHTML = ''
})

const layout = (
  <SessionPaneLayout
    tab={ESessionPaneTab.Details}
    setTab={() => undefined}
    sheetOpen
    setSheetOpen={() => undefined}
    layout={undefined}
    rememberLayout={() => undefined}
    collapsed
    setCollapsed={() => undefined}
  >
    <div>transcript</div>
  </SessionPaneLayout>
)

async function mount(node: ReactNode) {
  const root = createRoot(document.createElement('div'))
  roots.add(root)
  await act(async () => root.render(<TestQueryProvider client={client}>{node}</TestQueryProvider>))
}

describe('SessionPaneLayout session panel owner', () => {
  it('marks the narrow sheet with the session that owns it', async () => {
    await mount(
      <SessionPaneProvider value={paneValueFixture({ sessionId: 'session-owner' })}>
        {layout}
      </SessionPaneProvider>,
    )
    const owner = document.querySelector('[data-session-panel-owner]')
    expect(owner?.getAttribute('data-session-panel-owner')).toBe('session-owner')
    expect(owner?.getAttribute('data-slot')).toBe('sheet-content')
  })
})
