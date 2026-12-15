import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import type { ReactNode } from 'react'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import type { SessionSummary } from '@dltech/atlas-protocol'

import { Command, CommandList } from '@dltech/atlas-ui/components/command'
import { ArchivedResults, type ArchivedQuery } from '../archive-search'

const summaryOf = (args: Partial<SessionSummary> & { sessionId: string }): SessionSummary =>
  ({
    projectId: 'proj-1',
    title: null,
    naming: false,
    mainThreadId: args.sessionId,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
    archivedAt: '2026-12-14T09:00:00.000Z',
    model: { kind: 'pinned', ref: 'claude' },
    ...args,
  }) as SessionSummary

const queryOf = (overrides: Partial<Record<string, unknown>> = {}): ArchivedQuery =>
  ({
    data: { pages: [{ sessions: [] }], pageParams: [] },
    isPending: false,
    isFetching: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    refetch: () => {},
    fetchNextPage: () => {},
    ...overrides,
  }) as unknown as ArchivedQuery

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
})

async function mount(ui: ReactNode) {
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () =>
    root?.render(
      <Command>
        <CommandList>{ui}</CommandList>
      </Command>,
    ),
  )
}

const propsOf = (overrides: Partial<Parameters<typeof ArchivedResults>[0]> = {}) => ({
  query: queryOf(),
  rows: [] as SessionSummary[],
  term: '',
  pending: false,
  projectNames: new Map([['proj-1', 'Acme']]),
  restoring: new Set<string>(),
  onOpen: () => {},
  onRestore: () => {},
  ...overrides,
})

describe('ArchivedResults', () => {
  it('disambiguates matches with the project name and archived date', async () => {
    await mount(
      <ArchivedResults
        {...propsOf({
          rows: [summaryOf({ sessionId: 'ses-1', title: 'Weekly release notes' })],
        })}
      />,
    )

    expect(document.body.textContent).toContain('Weekly release notes')
    expect(document.body.textContent).toContain('Acme, archived')
  })

  it('disables restore and shows pending for a chat being restored', async () => {
    await mount(
      <ArchivedResults
        {...propsOf({
          rows: [summaryOf({ sessionId: 'ses-1', title: 'Weekly release notes' })],
          restoring: new Set(['ses-1']),
        })}
      />,
    )

    const button = document.querySelector<HTMLButtonElement>(
      '[aria-label="Restore Weekly release notes"]',
    )
    expect(button?.disabled).toBe(true)
    expect(button?.textContent).toContain('Restoring')
  })

  it('shows a searching state while the term is still settling', async () => {
    await mount(<ArchivedResults {...propsOf({ pending: true })} />)

    expect(document.body.textContent).toContain('Searching the archive')
  })

  it('offers a retry when the archive failed to load', async () => {
    let retried = false
    await mount(
      <ArchivedResults
        {...propsOf({
          query: queryOf({ isError: true, data: undefined, refetch: () => (retried = true) }),
        })}
      />,
    )

    expect(document.body.textContent).toContain('The archive is unavailable right now.')
    await act(async () => document.querySelector<HTMLButtonElement>('button')?.click())
    expect(retried).toBe(true)
  })

  it('loads older chats when more pages exist', async () => {
    await mount(
      <ArchivedResults
        {...propsOf({
          rows: [summaryOf({ sessionId: 'ses-1', title: 'First' })],
          query: queryOf({ hasNextPage: true }),
        })}
      />,
    )

    expect(document.body.textContent).toContain('Show older chats')
  })
})
