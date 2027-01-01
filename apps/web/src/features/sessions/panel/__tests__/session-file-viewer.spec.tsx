import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import {
  EChangeFileStatus,
  type EFilesRoot,
  type SessionChangesOutput,
} from '@dltech/atlas-protocol'
import { act, useMemo, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { EDesktopShortcut } from '@/features/desktop/desktop-shortcut'
import { dispatchShortcut, resetShortcutTargets } from '@/features/desktop/desktop-shortcut-targets'
import type { FileSource } from '@/features/threads/data/file-source'
import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

import { paneValueFixture, statusFixture } from './fixture'
import { SessionFileViewer } from '../context-viewer'
import { useSessionFileViewer } from '../context-viewer-state'
import { SessionPaneProvider, type SessionPaneValue } from '../pane-value'

const realApiClient = { ...(await import('@/lib/api-client')) }
const realChangesApi = { ...(await import('@/features/sessions/changes/changes-api')) }

mock.module('@/lib/api-client', () => ({
  api: {
    files: {
      read: { query: async ({ path }: { path: string }) => ({ file: refused(path) }) },
      tree: { query: async () => ({ entries: [{ name: 'app.ts', isDirectory: false }] }) },
      search: { query: async () => ({ paths: [], truncated: false }) },
    },
    sessions: {
      holdPod: { mutate: async () => ({ ok: true }) },
      wake: { mutate: async () => ({ ok: true }) },
    },
  },
  cloudCall: (promise: Promise<unknown>) => promise,
}))

mock.module('@/features/sessions/changes/changes-api', () => ({
  fetchChanges: async () => ({ checkouts: [checkout()] }),
  fetchChangeContent: async () => ({
    url: 'https://signed.test/current',
    hash: 'current',
    size: 4,
    validUntil: 0,
  }),
}))

const refused = (path: string) => ({ type: 'refused' as const, path, reason: 'nope' })

const checkout = (): SessionChangesOutput['checkouts'][number] => ({
  checkoutId: 'co-1',
  repo: 'owner/atlas',
  worktreePath: '/work/co-1',
  base: 'main',
  updatedAt: 1,
  files: [
    {
      path: 'app.ts',
      oldPath: null,
      status: EChangeFileStatus.Modified,
      additions: 1,
      deletions: 1,
      binary: false,
      size: 4,
      baseHash: 'base',
      currentHash: 'current',
    },
  ],
})

const sourceOf = (args: {
  sessionId: string
  checkoutId?: string | undefined
  root?: EFilesRoot | undefined
}): FileSource => ({
  browse: () => Promise.resolve([{ name: 'app.ts', isDirectory: false }]),
  search: () => Promise.resolve({ paths: [], truncated: false }),
  read: (input) => Promise.resolve(refused(input.path)),
})

const { CheckoutChoiceProvider } = await import('../../checkouts/checkout-choice-context')
const { FilesTab } = await import('../../files/files-tab')
const { ChangesTab } = await import('../../changes/changes-tab')

const live = (): SessionPaneValue => paneValueFixture({ status: statusFixture })

function Host() {
  const [value, setValue] = useState(live)
  const consumeOpenRequest = (id: number) =>
    setValue((held) => (held.openRequest?.id === id ? { ...held, openRequest: undefined } : held))
  const viewer = useSessionFileViewer(value.sessionId)
  const fileViewer = useMemo(() => viewer, [viewer])
  return (
    <TestQueryProvider client={createTestQueryClient()}>
      <SessionPaneProvider value={{ ...value, consumeOpenRequest, fileViewer }}>
        <CheckoutChoiceProvider
          sessionId="ses-1"
          status={value.status}
          currentWorktreePath="/work/co-1"
        >
          <div data-transcript>The transcript</div>
          <FilesTab sourceOf={sourceOf} />
          <ChangesTab />
          <SessionFileViewer
            sessionId={value.sessionId}
            target={fileViewer.target}
            reserveDetails={false}
            onClose={fileViewer.close}
          />
        </CheckoutChoiceProvider>
      </SessionPaneProvider>
    </TestQueryProvider>
  )
}

const roots = new Set<Root>()
const realFetch = globalThis.fetch

const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
  }
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = (async () => new Response('a\nb\n')) as typeof fetch
})

afterAll(async () => {
  globalThis.fetch = realFetch
  mock.module('@/lib/api-client', () => realApiClient)
  mock.module('@/features/sessions/changes/changes-api', () => realChangesApi)
  await unregisterDom()
})

beforeEach(() => window.localStorage.clear())

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
  resetShortcutTargets()
  window.localStorage.clear()
})

async function mount(): Promise<HTMLDivElement> {
  const host = document.createElement('div')
  const root = createRoot(host)
  roots.add(root)
  await act(async () => root.render(<Host />))
  await settle()
  return host
}

const viewerOf = (host: HTMLElement) => host.querySelector('[data-session-file-viewer]')

const fileRow = (host: HTMLElement) =>
  [...host.querySelectorAll('[data-files-tree] button')].find((button) =>
    button.textContent?.startsWith('app.ts'),
  )

const changedRow = (host: HTMLElement) => host.querySelector('[data-changed-path="app.ts"]')

const click = async (node: Element | null | undefined) => {
  if (!(node instanceof HTMLElement)) throw new Error('expected a clickable element')
  await act(async () => node.click())
  await settle()
}

describe('SessionFileViewer over the transcript', () => {
  it('closes the current file on the desktop close-tab intent without leaving the session', async () => {
    const host = await mount()
    await click(fileRow(host))
    const viewer = viewerOf(host)
    let handled = false
    await act(async () => {
      handled = dispatchShortcut({
        shortcut: { action: EDesktopShortcut.CloseTab },
        modalOpen: false,
        isVisible: () => true,
      })
    })
    expect(handled).toBe(true)
    await act(async () => viewer?.dispatchEvent(new Event('animationend', { bubbles: true })))
    expect(viewerOf(host)).toBeNull()
    expect(host.textContent).toContain('The transcript')
    expect(host.querySelector('[data-files-tree]')).not.toBeNull()
    expect(dispatchShortcut({ shortcut: { action: EDesktopShortcut.CloseTab } })).toBe(false)
  })

  it('does not close a file for a shortcut owned by another browser pane', async () => {
    const host = await mount()
    await click(fileRow(host))
    expect(
      dispatchShortcut({
        shortcut: { action: EDesktopShortcut.CloseTab, paneId: 'pane:other:tab-1' },
        modalOpen: false,
        isVisible: () => true,
      }),
    ).toBe(false)
    expect(viewerOf(host)).not.toBeNull()
  })

  it('opens a file from the Files tree over the transcript', async () => {
    const host = await mount()
    await click(fileRow(host))

    expect(viewerOf(host)?.getAttribute('data-session-file-kind')).toBe('workspace')
    expect(host.textContent).toContain('The transcript')
    expect(host.querySelector('[data-files-tree]')).not.toBeNull()
  })

  it('opens a changed file from the Changes list in the same dialog', async () => {
    const host = await mount()
    await click(fileRow(host))
    await click(changedRow(host))

    expect(host.querySelectorAll('[data-session-file-viewer]')).toHaveLength(1)
    expect(viewerOf(host)?.getAttribute('data-session-file-kind')).toBe('changes')
    expect(host.querySelector('[data-diff-body="app.ts"]')).not.toBeNull()
  })

  it('closes on Close and leaves the transcript in place', async () => {
    const host = await mount()
    await click(fileRow(host))
    const viewer = viewerOf(host)

    await act(async () => {
      host
        .querySelector<HTMLButtonElement>('[data-session-file-viewer] [aria-label="Close file"]')
        ?.click()
    })
    await act(async () => {
      viewer?.dispatchEvent(new Event('animationend', { bubbles: true }))
    })

    expect(viewerOf(host)).toBeNull()
    expect(host.textContent).toContain('The transcript')
  })

  it('closes on Escape', async () => {
    const host = await mount()
    await click(changedRow(host))
    const viewer = viewerOf(host)

    await act(async () => {
      viewer?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    await act(async () => {
      viewer?.dispatchEvent(new Event('animationend', { bubbles: true }))
    })

    expect(viewerOf(host)).toBeNull()
  })
})
