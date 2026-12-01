import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { EChangeFileStatus, type SessionChangesOutput } from '@dltech/atlas-protocol'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { emptyFileViewer, paneValueFixture } from '../../panel/__tests__/fixture'
import { ESessionFileKind, type SessionFileTarget } from '../../panel/context-viewer-state'
import { SessionPaneProvider, type SessionPaneValue } from '../../panel/pane-value'

const changes = { answer: undefined as SessionChangesOutput | undefined }
const opened: SessionFileTarget[] = []

const realChangesApi = { ...(await import('@/features/sessions/changes/changes-api')) }

mock.module('@/features/sessions/changes/changes-api', () => ({
  fetchChanges: async () => changes.answer ?? { checkouts: [] },
  fetchChangeContent: async () => {
    throw new Error('no content is read by the list')
  },
}))

const { CheckoutChoiceProvider } = await import('../../checkouts/checkout-choice-context')
const { ChangesTab } = await import('../changes-tab')
const { EPaneOpen } = await import('../../panel/pane-open')

const checkout = (
  overrides: Partial<SessionChangesOutput['checkouts'][number]> = {},
): SessionChangesOutput['checkouts'][number] => ({
  checkoutId: 'co-1',
  repo: 'owner/atlas',
  worktreePath: '/work/app',
  base: 'main',
  updatedAt: 1,
  files: [],
  ...overrides,
})

const file = (overrides: Record<string, unknown> = {}) => ({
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

const scrolled: Element[] = []
let realScrollIntoView: Element['scrollIntoView'] | undefined
const roots = new Set<Root>()

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  realScrollIntoView = Element.prototype.scrollIntoView
  Element.prototype.scrollIntoView = function (this: Element): void {
    scrolled.push(this)
  }
})

afterAll(async () => {
  if (realScrollIntoView === undefined) delete Element.prototype.scrollIntoView
  else Element.prototype.scrollIntoView = realScrollIntoView
  mock.module('@/features/sessions/changes/changes-api', () => realChangesApi)
  await unregisterDom()
})

beforeEach(() => {
  changes.answer = undefined
  opened.length = 0
  scrolled.length = 0
})

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
  window.localStorage.clear()
})

const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
  }
}

const wrap = (value: SessionPaneValue) => (
  <SessionPaneProvider
    value={{ ...value, fileViewer: emptyFileViewer({ open: (target) => opened.push(target) }) }}
  >
    <CheckoutChoiceProvider sessionId="ses-1" status={value.status}>
      <ChangesTab />
    </CheckoutChoiceProvider>
  </SessionPaneProvider>
)

const mountReadyList = async (): Promise<{
  send: (request: { kind: EPaneOpen; path: string; id: number }) => Promise<void>
}> => {
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.createElement('div'))
  roots.add(root)
  const base = paneValueFixture()
  await act(async () => root.render(wrap(base)))
  await settle()
  const send = async (request: { kind: EPaneOpen; path: string; id: number }) => {
    await act(async () => root.render(wrap({ ...base, openRequest: request })))
    await settle()
  }
  return { send }
}

describe('ChangesTab open request scroll', () => {
  it('scrolls the requested row into view once the list was already ready', async () => {
    changes.answer = { checkouts: [checkout({ files: [file()] })] }
    const { send } = await mountReadyList()

    await send({ kind: EPaneOpen.Changes, path: '/work/app/src/app.ts', id: 4 })

    expect(opened).toHaveLength(1)
    expect(opened[0]).toMatchObject({ kind: ESessionFileKind.Changes, checkoutId: 'co-1' })
    expect(scrolled.at(-1)?.getAttribute('data-changed-path')).toBe('src/app.ts')
  })

  it('scrolls the row of the requested checkout, not the one selected before it', async () => {
    changes.answer = {
      checkouts: [
        checkout({ checkoutId: 'co-1', files: [file()] }),
        checkout({ checkoutId: 'co-2', worktreePath: '/work/wt', files: [file()] }),
      ],
    }
    const { send } = await mountReadyList()

    await send({ kind: EPaneOpen.Changes, path: '/work/wt/src/app.ts', id: 5 })

    expect(opened[0]).toMatchObject({ kind: ESessionFileKind.Changes, checkoutId: 'co-2' })
    expect(
      scrolled.at(-1)?.closest('[data-changes-checkout]')?.getAttribute('data-changes-checkout'),
    ).toBe('co-2')
  })
})
