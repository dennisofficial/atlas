import { mock } from 'bun:test'
import { EChangeFileStatus, type SessionChangesOutput } from '@dltech/atlas-protocol'
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'

import { paneValueFixture } from '../../panel/__tests__/fixture'
import { emptyFileViewer } from '../../panel/__tests__/fixture'
import type { SessionFileTarget } from '../../panel/context-viewer-state'
import { SessionPaneProvider, type SessionPaneValue } from '../../panel/pane-value'

export const changes = { answer: undefined as SessionChangesOutput | Error | undefined }
const contentCalls: string[] = []
export const opened: SessionFileTarget[] = []

const realChangesApi = { ...(await import('@/features/sessions/changes/changes-api')) }

mock.module('@/features/sessions/changes/changes-api', () => ({
  fetchChanges: async () => {
    const answer = changes.answer
    if (answer instanceof Error) throw answer
    return answer ?? { checkouts: [] }
  },
  fetchChangeContent: async (args: { side: string }) => {
    contentCalls.push(args.side)
    return {
      url: `https://signed.test/${args.side}`,
      hash: args.side,
      size: 4,
      validUntil: 0,
    }
  },
}))

const { CheckoutChoiceProvider } = await import('../../checkouts/checkout-choice-context')
const { ChangesTab } = await import('../changes-tab')
export const { EPaneOpen } = await import('../../panel/pane-open')

const realFetch = globalThis.fetch

export const checkout = (overrides: Partial<SessionChangesOutput['checkouts'][number]> = {}) => ({
  checkoutId: 'co-1',
  repo: 'owner/atlas',
  worktreePath: '/work/app',
  base: 'main',
  updatedAt: Date.now(),
  files: [],
  ...overrides,
})

export const file = (overrides: Record<string, unknown> = {}) => ({
  path: 'src/app.ts',
  oldPath: null,
  status: EChangeFileStatus.Modified,
  additions: 1,
  deletions: 1,
  binary: false,
  size: 8,
  baseHash: 'base',
  currentHash: 'current',
  ...overrides,
})

export const roots = new Set<Root>()

const wrap = (value: SessionPaneValue = paneValueFixture()) => (
  <SessionPaneProvider
    value={{
      ...value,
      fileViewer: emptyFileViewer({ open: (target) => opened.push(target) }),
    }}
  >
    <CheckoutChoiceProvider
      sessionId="ses-1"
      status={value.status}
      currentWorktreePath={value.checkouts.primary === null ? undefined : '/work/app'}
    >
      <ChangesTab />
    </CheckoutChoiceProvider>
  </SessionPaneProvider>
)

export const render = (): string => renderToStaticMarkup(wrap())

export const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
  }
}

export async function mount(value: SessionPaneValue = paneValueFixture()): Promise<HTMLDivElement> {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  const root = createRoot(container)
  roots.add(root)
  await act(async () => root.render(wrap(value)))
  await settle()
  return container
}

const fetchOf = (async () => new Response('a\nb\n')) as typeof fetch

export const resetChangesTabState = (): void => {
  changes.answer = undefined
  contentCalls.length = 0
  opened.length = 0
  globalThis.fetch = fetchOf
}

export const unmountChangesTabRoots = async (): Promise<void> => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
  window.localStorage.clear()
}

export const restoreChangesTabModules = (): void => {
  globalThis.fetch = realFetch
  mock.module('@/features/sessions/changes/changes-api', () => realChangesApi)
}
