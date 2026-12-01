import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import {
  EChangeFileStatus,
  type FileContent,
  type SessionChangesOutput,
} from '@dltech/atlas-protocol'
import { act, useMemo, useState } from 'react'
import type { Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

type Read = {
  checkoutId: string | undefined
  path: string
  resolve: (value: { file: FileContent }) => void
}

const reads: Read[] = []
const changes: { current: SessionChangesOutput } = { current: { checkouts: [] } }

const realApiClient = { ...(await import('@/lib/api-client')) }
const realChangesApi = { ...(await import('@/features/sessions/changes/changes-api')) }

mock.module('@/lib/api-client', () => ({
  api: {
    files: {
      read: {
        query: (input: { checkoutId?: string; path: string }) =>
          new Promise((resolve) =>
            reads.push({ checkoutId: input.checkoutId, path: input.path, resolve }),
          ),
      },
    },
    sessions: {
      holdPod: { mutate: async () => ({ ok: true }) },
      wake: { mutate: async () => ({ ok: true }) },
    },
  },
  cloudCall: (promise: unknown) => promise,
}))

mock.module('@/features/sessions/changes/changes-api', () => ({
  fetchChanges: async () => changes.current,
  fetchChangeContent: async ({ side }: { side: string }) => ({
    url: `https://signed.test/${side}`,
    hash: side,
    size: 4,
    validUntil: 0,
  }),
}))

const { SessionFileViewer } = await import('../context-viewer')
const { ESessionFileKind, useSessionFileViewer } = await import('../context-viewer-state')
const { SessionPaneProvider } = await import('../pane-value')
const { CheckoutChoiceProvider } = await import('../../checkouts/checkout-choice-context')
const { paneValueFixture, statusFixture } = await import('./fixture')

const realFetch = globalThis.fetch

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

beforeEach(() => {
  reads.length = 0
  changes.current = {
    checkouts: [
      {
        checkoutId: 'co-1',
        repo: 'owner/atlas',
        worktreePath: '/work/co-1',
        base: 'main',
        updatedAt: 1,
        files: [
          {
            path: 'src/app.ts',
            oldPath: null,
            status: EChangeFileStatus.Modified,
            additions: 1,
            deletions: 1,
            binary: false,
            size: 8,
            baseHash: 'base',
            currentHash: 'current',
          },
        ],
      },
    ],
  }
  window.localStorage.clear()
})

const roots = new Set<Root>()

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
  window.localStorage.clear()
})

type Controls = {
  open: () => void
  openOther: () => void
  openChanges: () => void
  refresh: () => void
}

function Host(props: { reserveDetails: boolean; controls: Controls }) {
  const [since, setSince] = useState(0)
  const value = useMemo(
    () => paneValueFixture({ status: { ...statusFixture, since: String(since) } }),
    [since],
  )
  const viewer = useSessionFileViewer(value.sessionId)
  props.controls.open = () =>
    viewer.open({ kind: ESessionFileKind.Workspace, checkoutId: 'co-1', path: 'a.md' })
  props.controls.openOther = () =>
    viewer.open({ kind: ESessionFileKind.Workspace, checkoutId: 'co-2', path: 'a.md' })
  props.controls.openChanges = () =>
    viewer.open({
      kind: ESessionFileKind.Changes,
      checkoutId: 'co-1',
      file: changes.current.checkouts[0]?.files[0] ?? {
        path: 'src/app.ts',
        oldPath: null,
        status: EChangeFileStatus.Modified,
        additions: 1,
        deletions: 1,
        binary: false,
        size: 8,
        baseHash: 'base',
        currentHash: 'current',
      },
    })
  props.controls.refresh = () => setSince((value) => value + 1)
  return (
    <TestQueryProvider client={createTestQueryClient()}>
      <SessionPaneProvider value={{ ...value, fileViewer: viewer }}>
        <CheckoutChoiceProvider
          sessionId="ses-1"
          status={value.status}
          currentWorktreePath="/work/co-1"
        >
          <button type="button" data-opener="a" onClick={props.controls.open}>
            Open A
          </button>
          <button type="button" data-opener="b" onClick={props.controls.openOther}>
            Open B
          </button>
          <SessionFileViewer
            sessionId={value.sessionId}
            target={viewer.target}
            reserveDetails={props.reserveDetails}
            onClose={viewer.close}
          />
        </CheckoutChoiceProvider>
      </SessionPaneProvider>
    </TestQueryProvider>
  )
}

const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
  }
}

const mount = async (args: { reserveDetails?: boolean } = {}) => {
  const { createRoot } = await import('react-dom/client')
  const controls: Controls = {
    open: () => undefined,
    openOther: () => undefined,
    openChanges: () => undefined,
    refresh: () => undefined,
  }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  roots.add(root)
  await act(async () =>
    root.render(<Host reserveDetails={args.reserveDetails ?? false} controls={controls} />),
  )
  await settle()
  return { container, controls }
}

const viewerOf = (container: HTMLElement) => container.querySelector('[data-session-file-viewer]')

const clickOpener = async (container: HTMLElement, name: 'a' | 'b') => {
  const button = container.querySelector(`[data-opener="${name}"]`)
  if (!(button instanceof HTMLElement)) throw new Error(`missing opener ${name}`)
  await act(async () => {
    button.focus()
    button.click()
  })
  await settle()
}

const textFile = (path: string, content: string): FileContent => ({
  type: 'text',
  path,
  content,
  truncated: false,
  bytes: content.length,
})

const pendingRead = (args: { checkoutId: string; path: string }): Read => {
  const read = reads.find((row) => row.checkoutId === args.checkoutId && row.path === args.path)
  if (read === undefined) throw new Error(`no pending read for ${args.checkoutId}:${args.path}`)
  return read
}

const resolveRead = async (read: Read, content: string) => {
  await act(async () => read.resolve({ file: textFile(read.path, content) }))
  reads.splice(reads.indexOf(read), 1)
  await settle()
}

describe('SessionFileViewer shell', () => {
  it('keeps the base right inset when the details card is hidden', async () => {
    const { container, controls } = await mount({ reserveDetails: false })
    await act(async () => controls.open())

    const classes = viewerOf(container)?.className.split(' ') ?? []
    expect(classes).toContain('right-3')
    expect(classes).not.toContain('@min-[64rem]:right-[21.5rem]')
  })

  it('keeps the base right inset and reserves the details card when it is shown', async () => {
    const { container, controls } = await mount({ reserveDetails: true })
    await act(async () => controls.open())
    await settle()

    const classes = viewerOf(container)?.className.split(' ') ?? []
    expect(classes).toContain('right-3')
    expect(classes).toContain('@min-[64rem]:right-[21.5rem]')
  })

  it('captures the second opener, keeps focus in the dialog and returns to it on Escape', async () => {
    const { container } = await mount()
    await clickOpener(container, 'a')
    expect(document.activeElement).toBe(viewerOf(container))

    await clickOpener(container, 'b')
    expect(document.activeElement).toBe(viewerOf(container))

    await act(async () => {
      viewerOf(container)?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      )
    })
    await settle()
    expect(document.activeElement).toBe(container.querySelector('[data-opener="b"]'))
  })

  it('keeps focus in the dialog while the changes metadata refreshes', async () => {
    const { container, controls } = await mount()
    await act(async () => controls.openChanges())
    await settle()
    expect(document.activeElement).toBe(viewerOf(container))

    await act(async () => controls.refresh())
    await settle()

    expect(viewerOf(container)?.getAttribute('data-session-file-kind')).toBe('changes')
    expect(document.activeElement).toBe(viewerOf(container))
  })

  it('does not show one checkout file while another checkout file of the same path loads', async () => {
    const { container, controls } = await mount()
    await act(async () => controls.open())
    await settle()

    await resolveRead(pendingRead({ checkoutId: 'co-1', path: 'a.md' }), 'A content')
    expect(container.textContent).toContain('A content')
    expect(container.querySelector('[aria-label="Copy content"]')).not.toBeNull()

    await act(async () => controls.openOther())
    await settle()

    expect(container.textContent).not.toContain('A content')
    expect(container.querySelector('[aria-label="Copy content"]')).toBeNull()

    await resolveRead(pendingRead({ checkoutId: 'co-2', path: 'a.md' }), 'B content')
    expect(container.textContent).toContain('B content')
    expect(container.querySelector('[aria-label="Copy content"]')).not.toBeNull()
  })
})
