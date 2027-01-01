import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act, type ReactNode } from 'react'
import type { Root } from 'react-dom/client'
import * as realNavigation from 'next/navigation'

import { EBacklogState } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'

import { fakeFetch, trpcOk } from '@/features/threads/data/__tests__/trpc-fake'

mock.module('next/navigation', () => ({
  ...realNavigation,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}))

const AT = '2027-01-01T10:00:00.000Z'

const itemOf = (over: Partial<BacklogItemSummary> = {}): BacklogItemSummary => ({
  projectId: 'p1',
  number: 1,
  title: 'Flaky spec',
  routineId: null,
  routineName: null,
  position: 1024,
  state: EBacklogState.Found,
  reason: null,
  sessionId: null,
  holderTitle: null,
  claimedAt: null,
  foundBySessionId: null,
  lastSessionId: null,
  sessions: { found: null, asked: null, worked: null },
  area: [],
  pullRequest: null,
  decision: null,
  createdAt: AT,
  updatedAt: AT,
  closedAt: null,
  ...over,
})

const asking = itemOf({
  number: 2,
  title: 'Old snapshots',
  state: EBacklogState.NeedsDecision,
  sessions: { found: null, asked: { sessionId: 's 1', title: 'Sweep' }, worked: null },
  decision: {
    question: 'Delete them?',
    options: ['Yes', 'No'],
    recommended: 'Yes',
    why: 'Nothing reads them',
    askedAt: AT,
    askedBy: 's 1',
    answer: null,
  },
})

let root: Root | null = null
let container: HTMLDivElement | null = null

const settle = (): Promise<void> =>
  act(async () => new Promise<void>((done) => setTimeout(done, 20)))

const mount = async (children: ReactNode): Promise<HTMLElement> => {
  const { createTestQueryClient, TestQueryProvider } = await import(
    '@/lib/__tests__/query-test-provider'
  )
  const { createRoot } = await import('react-dom/client')
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const client = createTestQueryClient()
  await act(async () =>
    root?.render(<TestQueryProvider client={client}>{children}</TestQueryProvider>),
  )
  await settle()
  return container
}

const mountList = async (args: {
  items: readonly BacklogItemSummary[]
  routineId?: string
  onClearFilter?: () => void
}): Promise<HTMLElement> => {
  const { BacklogList } = await import('../backlog-list')
  fakeFetch(() => trpcOk({ items: args.items, total: args.items.length }))
  return mount(
    <BacklogList
      projectId="p1"
      routineId={args.routineId}
      onOpen={() => {}}
      onAdd={() => {}}
      onClearFilter={args.onClearFilter}
    />,
  )
}

const buttonOf = (host: HTMLElement, label: string): HTMLButtonElement => {
  const button = [...host.querySelectorAll('button')].find((candidate) =>
    (candidate.textContent ?? '').includes(label),
  )
  if (button === undefined) throw new Error(`no button labelled ${label}`)
  return button
}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  mock.module('next/navigation', () => realNavigation)
  await unregisterDom()
})

afterEach(async () => {
  const mounted = root
  if (mounted !== null) await act(async () => mounted.unmount())
  root = null
  container?.remove()
  container = null
})

describe('BacklogList', () => {
  it('shows the open question before the open items', async () => {
    const text = (await mountList({ items: [itemOf(), asking] })).textContent ?? ''
    expect(text).toContain('Needs your decision')
    expect(text.indexOf('Delete them?')).toBeLessThan(text.indexOf('Flaky spec'))
  })

  it('links the session that holds an item', async () => {
    const held = itemOf({
      state: EBacklogState.InProgress,
      sessionId: 's 1',
      holderTitle: 'Sweep',
    })
    const host = await mountList({ items: [held] })
    expect(host.querySelector('a[href="/sessions/s%201"]')?.textContent).toBe('Sweep')
  })

  it('teaches the list when it is empty', async () => {
    const host = await mountList({ items: [] })
    expect(host.textContent).toContain('You and your agents share this list')
    expect(buttonOf(host, 'Add item')).toBeDefined()
  })

  it('offers to clear the filter when only the filter is empty', async () => {
    const handleClearFilter = mock(() => {})
    const host = await mountList({
      items: [],
      routineId: 'sweep',
      onClearFilter: handleClearFilter,
    })
    await act(async () => buttonOf(host, 'Show all items').click())
    expect(handleClearFilter).toHaveBeenCalledTimes(1)
  })
})

describe('BacklogDecision', () => {
  it('sends the chosen option for the question that is on screen', async () => {
    const { BacklogDecision } = await import('../backlog-decision')
    const calls = fakeFetch(() => trpcOk({ ok: true, item: asking, sessionId: 's 1' }))
    const host = await mount(<BacklogDecision item={asking} context="Acme" />)
    expect(host.textContent).toContain('Acme')
    expect(host.querySelector('a[href="/sessions/s%201"]')).not.toBeNull()
    expect(buttonOf(host, 'Answer').disabled).toBe(true)

    await act(async () => host.querySelector<HTMLElement>('[role="radio"]')?.click())
    await act(async () => buttonOf(host, 'Answer').click())
    await settle()

    expect(calls.find((call) => call.url.includes('backlog.answer'))?.body).toEqual({
      projectId: 'p1',
      number: 2,
      askedAt: AT,
      option: 'Yes',
    })
  })
})

describe('refreshBacklog', () => {
  it('marks only the backlog that changed, and the decisions of all projects', async () => {
    const { createTestQueryClient } = await import('@/lib/__tests__/query-test-provider')
    const { BACKLOG_DECISIONS_KEY, openBacklogKeyOf, refreshBacklog } = await import(
      '../data/backlog-api'
    )
    const client = createTestQueryClient()
    const keys = [
      openBacklogKeyOf({ projectId: 'p1', routineId: undefined }),
      openBacklogKeyOf({ projectId: 'p2', routineId: undefined }),
      BACKLOG_DECISIONS_KEY,
      'routines',
    ]
    for (const key of keys) client.setQueryData([key], { value: [] })
    const stale = () => keys.filter((key) => client.getQueryState([key])?.isInvalidated)

    await refreshBacklog({ client, projectId: 'p1' })
    expect(stale()).toEqual([keys[0] ?? '', BACKLOG_DECISIONS_KEY])
    await refreshBacklog({ client, projectId: undefined })
    expect(stale()).toEqual(keys.slice(0, 3))
  })
})
