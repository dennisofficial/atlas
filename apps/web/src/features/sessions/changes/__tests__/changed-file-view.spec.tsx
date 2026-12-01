import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { EChangeFileStatus, type SessionChangesOutput } from '@dltech/atlas-protocol'
import { act, useMemo, useState } from 'react'
import type { Root } from 'react-dom/client'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { paneValueFixture, statusFixture } from '../../panel/__tests__/fixture'
import { SessionPaneProvider } from '../../panel/pane-value'

const answer: { current: SessionChangesOutput | undefined } = { current: undefined }
const contentCalls: unknown[] = []
let fetchText = 'first-line'

const realChangesApi = { ...(await import('@/features/sessions/changes/changes-api')) }

mock.module('@/features/sessions/changes/changes-api', () => ({
  fetchChanges: async () => answer.current ?? { checkouts: [] },
  fetchChangeContent: async (args: { side: string }) => {
    contentCalls.push(args)
    return {
      url: `https://signed.test/${args.side}`,
      hash: args.side,
      size: 4,
      validUntil: 0,
    }
  },
}))

const { CheckoutChoiceProvider } = await import('../../checkouts/checkout-choice-context')
const { ChangedFileView } = await import('../changed-file-view')
const { ChangesTab } = await import('../changes-tab')
const { resetChangeCaches } = await import('../use-changed-file')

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
  currentHash: 'old',
  ...overrides,
})

const target = file()

const realFetch = globalThis.fetch

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  globalThis.fetch = realFetch
  mock.module('@/features/sessions/changes/changes-api', () => realChangesApi)
  await unregisterDom()
})

beforeEach(() => {
  answer.current = { checkouts: [checkout({ files: [file()] })] }
  contentCalls.length = 0
  fetchText = 'first-line'
  resetChangeCaches()
  globalThis.fetch = (async (input: RequestInfo | URL) =>
    new Response(`${String(input).includes('/base') ? 'base-line' : fetchText}\n`)) as typeof fetch
  window.localStorage.clear()
})

const roots = new Set<Root>()

afterEach(async () => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
  window.localStorage.clear()
})

type Controls = { refresh: () => void }

function Host(props: { withTab: boolean; controls: Controls }) {
  const [since, setSince] = useState(0)
  props.controls.refresh = () => setSince((value) => value + 1)
  const value = useMemo(
    () => paneValueFixture({ status: { ...statusFixture, since: String(since) } }),
    [since],
  )
  return (
    <SessionPaneProvider value={value}>
      <CheckoutChoiceProvider
        sessionId="ses-1"
        status={value.status}
        currentWorktreePath="/work/app"
      >
        {props.withTab ? <ChangesTab /> : null}
        <ChangedFileView
          sessionId="ses-1"
          checkoutId="co-1"
          file={target}
          onClose={() => undefined}
        />
      </CheckoutChoiceProvider>
    </SessionPaneProvider>
  )
}

const settle = async (): Promise<void> => {
  for (let round = 0; round < 6; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60))
    })
  }
}

const mount = async (args: { withTab?: boolean } = {}) => {
  const { createRoot } = await import('react-dom/client')
  const controls: Controls = { refresh: () => undefined }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  roots.add(root)
  await act(async () => root.render(<Host withTab={args.withTab ?? false} controls={controls} />))
  await settle()
  const refresh = async () => {
    await act(async () => controls.refresh())
    await settle()
  }
  const unmount = async () => {
    roots.delete(root)
    await act(async () => root.unmount())
    container.remove()
  }
  return { container, refresh, unmount }
}

describe('ChangedFileView metadata', () => {
  it('keeps one header with the path once and the live counts over the embedded rows', async () => {
    const { container } = await mount()
    const headers = container.querySelectorAll('[data-changed-file-view] header')
    expect(headers).toHaveLength(1)

    const text = container.querySelector('[data-changed-file-view]')?.textContent ?? ''
    expect(text.match(/src\/app\.ts/g)).toHaveLength(1)
    expect(headers[0]?.textContent).toContain('+1')
    expect(headers[0]?.textContent).toContain('−1')

    expect(container.querySelector('[data-diff-viewer="embedded"]')).not.toBeNull()
    expect(container.querySelector('[data-diff-viewer="card"]')).toBeNull()
    expect(
      container.querySelector('[data-diff-body="src/app.ts"] [data-kind="add"]'),
    ).not.toBeNull()
  })

  it('follows header counts from the live metadata and drops them when the file is gone', async () => {
    const { container, refresh } = await mount()
    const totals = () => container.querySelector('[data-changed-file-totals]')
    expect(totals()?.textContent).toContain('+1')

    answer.current = { checkouts: [checkout({ files: [file({ additions: 7, deletions: 3 })] })] }
    await refresh()

    expect(totals()?.textContent).toContain('+7')
    expect(totals()?.textContent).toContain('−3')

    answer.current = { checkouts: [checkout({ files: [] })] }
    await refresh()

    expect(totals()).toBeNull()
  })

  it('shows only the added side when nothing was removed', async () => {
    answer.current = { checkouts: [checkout({ files: [file({ additions: 5, deletions: 0 })] })] }
    const { container } = await mount()
    const totals = container.querySelector('[data-changed-file-totals]')

    expect(totals?.textContent).toContain('+5')
    expect(totals?.textContent).not.toContain('−')
  })

  it('hides the totals for a binary file with no line counts', async () => {
    answer.current = {
      checkouts: [
        checkout({ files: [file({ additions: 0, deletions: 0, binary: true, size: null })] }),
      ],
    }
    const { container } = await mount()

    expect(container.querySelector('[data-changed-file-totals]')).toBeNull()
    expect(container.querySelector('[data-changed-file-gone]')).toBeNull()
  })

  it('follows refreshed hashes from the provider while the Changes tab is unmounted', async () => {
    const { container, refresh } = await mount()
    expect(container.textContent).toContain('first-line')
    const before = contentCalls.length

    answer.current = { checkouts: [checkout({ files: [file({ currentHash: 'new' })] })] }
    fetchText = 'second-line'
    await refresh()

    expect(contentCalls.length).toBeGreaterThan(before)
    expect(container.textContent).toContain('second-line')
  })

  it('follows a status change to deleted from the provider', async () => {
    const { container, refresh } = await mount()
    expect(container.querySelector('[data-diff-deleted]')).toBeNull()

    answer.current = {
      checkouts: [
        checkout({
          files: [file({ status: EChangeFileStatus.Deleted, currentHash: null, additions: 0 })],
        }),
      ],
    }
    await refresh()

    expect(container.querySelector('[data-diff-deleted]')).not.toBeNull()
  })

  it('stops showing the diff once the file is no longer changed', async () => {
    const { container, refresh } = await mount()
    expect(container.querySelector('[data-diff-body]')).not.toBeNull()

    answer.current = { checkouts: [checkout({ files: [] })] }
    await refresh()

    expect(container.querySelector('[data-diff-body]')).toBeNull()
    expect(container.querySelector('[data-changed-file-gone]')).not.toBeNull()
  })

  it('follows refreshed metadata while the Changes tab is mounted', async () => {
    const { container, refresh } = await mount({ withTab: true })
    expect(container.querySelector('[data-changed-path="src/app.ts"]')).not.toBeNull()

    answer.current = {
      checkouts: [checkout({ files: [file({ status: EChangeFileStatus.Deleted })] })],
    }
    await refresh()

    expect(container.querySelector('[data-diff-deleted]')).not.toBeNull()
  })
})
