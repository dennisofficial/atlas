import { mock } from 'bun:test'
import {
  ESandboxStatus,
  type EFilesRoot,
  type SessionChangesOutput,
  type SessionStatusOutput,
} from '@dltech/atlas-protocol'
import { ESessionStatus } from '@dltech/atlas-core'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import type { FileSource } from '@/features/threads/data/file-source'
import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'
import { paneValueFixture } from '../../panel/__tests__/fixture'
import { SessionPaneProvider, type SessionPaneValue } from '../../panel/pane-value'

const realApiClient = { ...(await import('@/lib/api-client')) }
const realChangesApi = { ...(await import('@/features/sessions/changes/changes-api')) }

export const podCalls: string[] = []
export const browsed: string[] = []

const mirrorFile = {
  type: 'text' as const,
  path: 'plan.md',
  content: 'The plan',
  truncated: false,
  bytes: 6,
}

const videoFile = (path: string) => ({
  type: 'video' as const,
  path,
  mime: 'video/mp4',
  bytes: 7118,
  url: 'https://signed.test/play',
  downloadUrl: 'https://signed.test/download',
})

const audioFile = (path: string) => ({
  type: 'audio' as const,
  path,
  mime: 'audio/mp4',
  bytes: 2048,
  url: 'https://signed.test/play',
  downloadUrl: 'https://signed.test/download',
})

const fileAt = (path: string) => {
  if (path.endsWith('.mp4')) return videoFile(path)
  if (path.endsWith('.m4a')) return audioFile(path)
  if (path.endsWith('.bin')) return { type: 'pending' as const, path }
  return { ...mirrorFile, path }
}

mock.module('@/lib/api-client', () => ({
  api: {
    contextMirror: {
      list: { query: async () => ({ files: [] }) },
      read: { query: async ({ path }: { path: string }) => ({ file: fileAt(path) }) },
    },
    sessions: {
      holdPod: {
        mutate: async ({ sessionId }: { sessionId: string }) => {
          podCalls.push(`holdPod:${sessionId}`)
          return { ok: true }
        },
      },
      wake: {
        mutate: async ({ sessionId }: { sessionId: string }) => {
          podCalls.push(`wake:${sessionId}`)
          return { ok: true }
        },
      },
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

const { CheckoutChoiceProvider } = await import('../../checkouts/checkout-choice-context')
export const { EPaneOpen } = await import('../../panel/pane-open')
const { useSessionFileViewer } = await import('../../panel/context-viewer-state')
const { SessionFileViewer } = await import('../../panel/context-viewer')
const { FilesTab } = await import('../files-tab')

const checkout = (): SessionChangesOutput['checkouts'][number] => ({
  checkoutId: 'co-1',
  repo: 'owner/atlas',
  worktreePath: '/work/co-1',
  base: 'main',
  updatedAt: 1,
  files: [],
})

const sourceOf = (args: {
  sessionId: string
  checkoutId?: string | undefined
  root?: EFilesRoot | undefined
}): FileSource => ({
  browse: (input) => {
    browsed.push(input.directory)
    return Promise.resolve([{ name: 'src', isDirectory: false }])
  },
  search: () => Promise.resolve({ paths: [], truncated: false }),
  read: (input) => Promise.resolve({ type: 'refused', path: input.path, reason: 'nope' }),
})

const statusOf = (sandbox: ESandboxStatus): SessionStatusOutput => ({
  state: ESessionStatus.Idle,
  lease:
    sandbox === ESandboxStatus.Running
      ? { epoch: 1, holderHostId: 7, live: true }
      : { epoch: 1, holderHostId: null, live: false },
  sandbox: { status: sandbox, at: '2026-01-01T00:00:00.000Z' },
})

export const runningValue = (): SessionPaneValue =>
  paneValueFixture({ status: statusOf(ESandboxStatus.Running) })

export const sleepingValue = (): SessionPaneValue =>
  paneValueFixture({ status: statusOf(ESandboxStatus.Sleeping) })

export const withOpen = (
  value: SessionPaneValue,
  path: string,
  kind: EPaneOpen = EPaneOpen.File,
): SessionPaneValue => ({ ...value, openRequest: { kind, path, id: 1 } })

function Wrapped(props: { value: SessionPaneValue }) {
  const [value, setValue] = useState(props.value)
  const consumeOpenRequest = (id: number) =>
    setValue((held) => (held.openRequest?.id === id ? { ...held, openRequest: undefined } : held))
  const viewer = useSessionFileViewer(value.sessionId)
  return (
    <TestQueryProvider client={createTestQueryClient()}>
      <SessionPaneProvider value={{ ...value, consumeOpenRequest, fileViewer: viewer }}>
        <CheckoutChoiceProvider
          sessionId="ses-1"
          status={value.status}
          currentWorktreePath="/work/co-1"
        >
          <FilesTab sourceOf={sourceOf} />
          <SessionFileViewer
            sessionId={value.sessionId}
            target={viewer.target}
            reserveDetails
            onClose={viewer.close}
          />
        </CheckoutChoiceProvider>
      </SessionPaneProvider>
    </TestQueryProvider>
  )
}

export const roots = new Set<Root>()

export const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
  }
}

export async function mount(value: SessionPaneValue): Promise<HTMLDivElement> {
  const host = document.createElement('div')
  const root = createRoot(host)
  roots.add(root)
  await act(async () => root.render(<Wrapped value={value} />))
  await settle()
  return host
}

export const resetFilesTabContextState = (): void => {
  podCalls.length = 0
  browsed.length = 0
}

export const unmountFilesTabContextRoots = async (): Promise<void> => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
}

export const restoreFilesTabContextModules = (): void => {
  mock.module('@/lib/api-client', () => realApiClient)
  mock.module('@/features/sessions/changes/changes-api', () => realChangesApi)
}

export const contextFileOf = (host: HTMLElement) =>
  host
    .querySelector('[data-session-file-viewer] [data-context-file]')
    ?.getAttribute('data-context-file') ?? null

export const closeViewer = async (host: HTMLElement): Promise<void> => {
  const viewer = host.querySelector('[data-session-file-viewer]')
  await act(async () => {
    host
      .querySelector<HTMLButtonElement>('[data-session-file-viewer] [aria-label="Close file"]')
      ?.click()
  })
  await act(async () => {
    viewer?.dispatchEvent(new Event('animationend', { bubbles: true }))
  })
}
