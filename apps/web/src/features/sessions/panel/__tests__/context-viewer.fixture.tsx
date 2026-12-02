import { expect } from 'bun:test'
import { act } from 'react'

import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'

import { contextFileKey } from '../../data/context-files'
import { SessionFileViewer } from '../context-viewer'
import { type SessionFileTarget, useSessionFileViewer } from '../context-viewer-state'
import { SessionPaneProvider } from '../pane-value'
import { paneValueFixture } from './fixture'

export const mounted: Array<() => void> = []

const PATHS = ['plan.md', 'docs/notes.md', 'heading.md']

export const REPORT_PATH = 'artifacts/cpu-benchmark.md'
export const AUDIT_PATH = 'evidence/cpu-benchmark/audit.json'

const contentOf = (path: string): string => {
  if (path === 'heading.md') return '# Big title'
  if (path === REPORT_PATH) return 'Read the [audit](../evidence/cpu-benchmark/audit.json).'
  if (path === AUDIT_PATH) return '{"score": 97}'
  return `Body of ${path}`
}

type Controls = {
  open: (target: SessionFileTarget) => void
  view: (path: string) => void
  toggle: (path: string) => void
}

export const mountViewer = async (args: { sessionId?: string; reserveDetails?: boolean } = {}) => {
  const value = paneValueFixture(args.sessionId === undefined ? {} : { sessionId: args.sessionId })
  const client = createTestQueryClient()
  for (const path of [...PATHS, REPORT_PATH, AUDIT_PATH]) {
    client.setQueryData(contextFileKey({ sessionId: value.sessionId, path }), {
      file: {
        type: 'text',
        path,
        content: contentOf(path),
        truncated: false,
        bytes: 8,
      },
    })
  }
  client.setQueryData(contextFileKey({ sessionId: value.sessionId, path: 'shot.png' }), {
    file: {
      type: 'image',
      path: 'shot.png',
      mime: 'image/png',
      bytes: 2048,
      url: 'https://signed.test/shot',
      downloadUrl: 'https://signed.test/shot-download',
    },
  })
  const controls: Controls = {
    open: () => undefined,
    view: () => undefined,
    toggle: () => undefined,
  }
  function Host() {
    const viewer = useSessionFileViewer(value.sessionId)
    controls.open = viewer.open
    controls.view = viewer.view
    controls.toggle = viewer.toggle
    return (
      <SessionPaneProvider value={{ ...value, fileViewer: viewer }}>
        <SessionFileViewer
          sessionId={value.sessionId}
          target={viewer.target}
          reserveDetails={args.reserveDetails ?? true}
          onClose={viewer.close}
        />
      </SessionPaneProvider>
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
        <Host />
      </TestQueryProvider>,
    ),
  )
  const view = (path: string) => act(async () => controls.view(path))
  const toggle = (path: string) => act(async () => controls.toggle(path))
  const open = (target: SessionFileTarget) => act(async () => controls.open(target))
  return { container, view, toggle, open }
}

export const viewerOf = (container: HTMLElement) =>
  container.querySelector('[data-session-file-viewer]')

export const expectLeavesAfterAnimation = async (container: HTMLElement) => {
  const viewer = viewerOf(container)
  expect(viewer?.hasAttribute('data-leaving')).toBe(true)
  await act(async () => {
    viewer?.dispatchEvent(new Event('animationend', { bubbles: true }))
  })
  expect(viewerOf(container)).toBeNull()
}

export const viewed = (container: HTMLElement) =>
  container.querySelector('[data-context-file]')?.getAttribute('data-context-file') ?? null
