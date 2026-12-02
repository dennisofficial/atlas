import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import type { FileSource } from '@/features/threads/data/file-source'
import { paneValueFixture } from '../../panel/__tests__/fixture'
import { ESessionFileKind, type SessionFileTarget } from '../../panel/context-viewer-state'
import { SessionPaneProvider } from '../../panel/pane-value'

const realApiClient = { ...(await import('@/lib/api-client')) }

mock.module('@/lib/api-client', () => ({
  api: {
    sessions: { holdPod: { mutate: async () => ({ ok: true }) } },
  },
  cloudCall: (promise: Promise<unknown>) => promise,
}))

const { WorkspaceFileView } = await import('../workspace-file-view')

const REPORT_PATH = 'artifacts/cpu-benchmark.md'
const AUDIT_PATH = 'evidence/cpu-benchmark/audit.json'

const contentOf = (path: string): string =>
  path === REPORT_PATH
    ? 'Read the [audit](../evidence/cpu-benchmark/audit.json).'
    : `Body of ${path}`

const source: FileSource = {
  browse: async () => [],
  search: async () => ({ paths: [], truncated: false }),
  read: async ({ path }) => ({ type: 'text', path, content: contentOf(path), truncated: false }),
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
  mock.module('@/lib/api-client', () => realApiClient)
})

const mountWorkspaceFile = async (opened: SessionFileTarget[]) => {
  const value = paneValueFixture({
    fileViewer: {
      target: undefined,
      path: undefined,
      open: (target) => opened.push(target),
      view: () => undefined,
      toggle: () => undefined,
      close: () => undefined,
    },
  })
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <SessionPaneProvider value={value}>
        <WorkspaceFileView
          sessionId={value.sessionId}
          checkoutId="co-keep"
          path={REPORT_PATH}
          onClose={() => undefined}
          source={source}
        />
      </SessionPaneProvider>,
    ),
  )
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10))
  })
  return { host, unmount: () => act(async () => root.unmount()) }
}

describe('WorkspaceFileView file links', () => {
  it('opens a linked file in the same checkout', async () => {
    const opened: SessionFileTarget[] = []
    const { host, unmount } = await mountWorkspaceFile(opened)

    const link = [...host.querySelectorAll('a')].find((anchor) => anchor.textContent === 'audit')
    expect(link).not.toBeNull()

    await act(async () => {
      link?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })

    expect(opened).toEqual([
      { kind: ESessionFileKind.Workspace, checkoutId: 'co-keep', path: AUDIT_PATH },
    ])
    await unmount()
  })
})
