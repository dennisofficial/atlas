import { mock } from 'bun:test'
import {
  ESandboxStatus,
  type EFilesRoot,
  type SessionChangesOutput,
  type SessionStatusOutput,
} from '@dltech/atlas-protocol'
import { ESessionStatus, podPowerOf } from '@dltech/atlas-core'
import { act, useMemo, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import type { FileSource } from '@/features/threads/data/file-source'
import { createTestQueryClient, TestQueryProvider } from '@/lib/__tests__/query-test-provider'
import { paneValueFixture } from '../../panel/__tests__/fixture'
import { type SessionFileTarget, useSessionFileViewer } from '../../panel/context-viewer-state'
import { SessionPaneProvider, type SessionPaneValue } from '../../panel/pane-value'

export const changes = { answer: undefined as SessionChangesOutput | Error | undefined }
const realApiClient = { ...(await import('@/lib/api-client')) }
const realChangesApi = { ...(await import('@/features/sessions/changes/changes-api')) }

mock.module('@/lib/api-client', () => ({
  api: {
    sessions: {
      holdPod: { mutate: async () => ({ ok: true }) },
      wake: { mutate: async () => ({ ok: true }) },
    },
  },
  cloudCall: (promise: Promise<unknown>) => promise,
}))

mock.module('@/features/sessions/changes/changes-api', () => ({
  fetchChanges: async () => {
    const answer = changes.answer
    if (answer instanceof Error) throw answer
    return answer ?? { checkouts: [] }
  },
  fetchChangeContent: async () => ({
    url: 'https://signed.test/current',
    hash: 'current',
    size: 4,
    validUntil: 0,
  }),
}))

const { CheckoutChoiceProvider, useCheckoutChoice } = await import(
  '../../checkouts/checkout-choice-context'
)
const { EPaneOpen } = await import('../../panel/pane-open')
const { FilesTab } = await import('../files-tab')

export const browsed: string[] = []
const reads: string[] = []
export const opened: SessionFileTarget[] = []
export const sources: {
  sessionId: string
  checkoutId?: string | undefined
  root?: EFilesRoot | undefined
}[] = []

export const names = new Map<string, string>()
export const folders = new Set<string>()

const sourceOf = (args: {
  sessionId: string
  checkoutId?: string | undefined
  root?: EFilesRoot | undefined
}): FileSource => {
  sources.push(args)
  return {
    browse: (input) => {
      browsed.push(input.directory)
      const name = names.get(args.checkoutId ?? '') ?? 'src'
      return Promise.resolve([{ name, isDirectory: folders.has(name) }])
    },
    search: () => Promise.resolve({ paths: [], truncated: false }),
    read: (input) => {
      reads.push(input.path)
      return Promise.resolve({ type: 'refused', path: input.path, reason: 'nope' })
    },
  }
}

export const checkout = (overrides: Partial<SessionChangesOutput['checkouts'][number]> = {}) => ({
  checkoutId: overrides.checkoutId ?? 'co-1',
  repo: 'owner/atlas',
  worktreePath: `/work/${overrides.checkoutId ?? 'co-1'}`,
  base: 'main',
  updatedAt: 1,
  files: [],
  ...overrides,
})

const statusOf = (args: {
  sandbox: ESandboxStatus
  holderHostId: number | null
  live: boolean
}): SessionStatusOutput => ({
  state: ESessionStatus.Idle,
  lease: { epoch: 1, holderHostId: args.holderHostId, live: args.live },
  sandbox: { status: args.sandbox, at: '2026-01-01T00:00:00.000Z' },
  pod: {
    phase: 'steady',
    power: podPowerOf({
      sandboxStatus: args.sandbox,
      sandboxStatusAt: '2026-01-01T00:00:00.000Z',
      sandboxStatusReason: null,
      parkError: null,
    }),
  },
})

export const valueOf = (live: boolean): SessionPaneValue =>
  paneValueFixture({
    status: statusOf({
      sandbox: live ? ESandboxStatus.Running : ESandboxStatus.Sleeping,
      holderHostId: live ? 7 : null,
      live,
    }),
  })

export const attachedValue = (): SessionPaneValue =>
  paneValueFixture({
    status: statusOf({ sandbox: ESandboxStatus.Running, holderHostId: null, live: false }),
  })

export const withOpen = (value: SessionPaneValue, path: string): SessionPaneValue => ({
  ...value,
  openRequest: { kind: EPaneOpen.File, path, id: 1 },
})

function Wrapped(props: {
  value: SessionPaneValue
  pick?: { checkoutId: string } | undefined
  readyDeadlineMs?: number | undefined
}) {
  const [value, setValue] = useState(props.value)
  const consumeOpenRequest = (id: number) =>
    setValue((held) => (held.openRequest?.id === id ? { ...held, openRequest: undefined } : held))
  const viewer = useSessionFileViewer(value.sessionId)
  const fileViewer = useMemo(
    () => ({
      ...viewer,
      open: (target: SessionFileTarget) => {
        opened.push(target)
        viewer.open(target)
      },
    }),
    [viewer],
  )
  return (
    <TestQueryProvider client={createTestQueryClient()}>
      <SessionPaneProvider value={{ ...value, consumeOpenRequest, fileViewer }}>
        <CheckoutChoiceProvider
          sessionId="ses-1"
          status={value.status}
          currentWorktreePath="/work/co-1"
        >
          {props.pick === undefined ? null : <Picker checkoutId={props.pick.checkoutId} />}
          <FilesTab sourceOf={sourceOf} readyDeadlineMs={props.readyDeadlineMs} />
        </CheckoutChoiceProvider>
      </SessionPaneProvider>
    </TestQueryProvider>
  )
}

export const wrap = (
  value: SessionPaneValue,
  pick?: { checkoutId: string },
  readyDeadlineMs?: number,
) => <Wrapped value={value} pick={pick} readyDeadlineMs={readyDeadlineMs} />

function Picker(props: { checkoutId: string }) {
  const { select } = useCheckoutChoice()
  return (
    <button type="button" data-pick-checkout onClick={() => select(props.checkoutId)}>
      pick
    </button>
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

export async function mount(
  value: SessionPaneValue,
  pick?: { checkoutId: string },
  readyDeadlineMs?: number,
): Promise<HTMLDivElement> {
  const host = document.createElement('div')
  const root = createRoot(host)
  roots.add(root)
  await act(async () => root.render(wrap(value, pick, readyDeadlineMs)))
  await settle()
  return host
}

export async function mountFailingTree(): Promise<HTMLDivElement> {
  const failingSource = (args: {
    sessionId: string
    checkoutId?: string | undefined
  }): FileSource => {
    sources.push(args)
    return {
      browse: () => Promise.reject(new Error('pod refused the listing')),
      search: () => Promise.resolve({ paths: [], truncated: false }),
      read: () => Promise.resolve({ type: 'refused', path: 'a.ts', reason: 'nope' }),
    }
  }
  const value = valueOf(true)
  const host = document.createElement('div')
  const root = createRoot(host)
  roots.add(root)
  await act(async () =>
    root.render(
      <TestQueryProvider client={createTestQueryClient()}>
        <SessionPaneProvider value={value}>
          <CheckoutChoiceProvider sessionId="ses-1" status={value.status}>
            <FilesTab sourceOf={failingSource} />
          </CheckoutChoiceProvider>
        </SessionPaneProvider>
      </TestQueryProvider>,
    ),
  )
  await settle()
  return host
}

export const resetFilesTabState = (): void => {
  browsed.length = 0
  reads.length = 0
  opened.length = 0
  sources.length = 0
  names.clear()
  folders.clear()
  changes.answer = { checkouts: [checkout()] }
}

export const unmountFilesTabRoots = async (): Promise<void> => {
  for (const root of roots) await act(async () => root.unmount())
  roots.clear()
  window.localStorage.clear()
}

export const restoreFilesTabModules = (): void => {
  mock.module('@/lib/api-client', () => realApiClient)
  mock.module('@/features/sessions/changes/changes-api', () => realChangesApi)
}
