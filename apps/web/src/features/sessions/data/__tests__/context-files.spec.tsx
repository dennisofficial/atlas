import { afterAll, afterEach, beforeAll, describe, expect, it, spyOn } from 'bun:test'
import { toEventId, toRunId, toThreadId, type Hash, type RecordEvent } from '@dltech/atlas-core'
import { act } from 'react'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { createTestQueryClient } from '@/lib/__tests__/query-test-provider'

import { sessionEventSchema, sessionEventTypes } from '../../registered-plugins'
import type { ContextChange } from '@dltech/atlas-session-details'
import {
  contextFileKey,
  contextFilesKey,
  contextMirrorKey,
  useContextMirrorRefresh,
} from '../context-files'

const mounted: Array<() => void> = []

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(async () => {
  for (const unmount of mounted.splice(0)) await act(async () => unmount())
})

const eventOf = (seq: number, paths: string[]): RecordEvent => ({
  id: toEventId(`t:${seq}`),
  seq,
  threadId: toThreadId('t'),
  runId: toRunId('r'),
  depth: 0,
  at: '2026-11-23T12:00:00.000Z',
  epoch: 1,
  prevHash: 'a'.repeat(64) as Hash,
  type: 'context-changed',
  paths,
})

describe('context-changed events', () => {
  it('reaches the web stream as a known event', () => {
    expect(sessionEventTypes.has('context-changed')).toBe(true)
    expect(sessionEventSchema.safeParse(eventOf(1, ['plan.md'])).success).toBe(true)
  })
})

const RefreshHost = (props: { changed: ContextChange | undefined; turnEnds: number }) => {
  useContextMirrorRefresh({
    sessionId: 'ses-1',
    changed: props.changed,
    turnEnds: props.turnEnds,
  })
  return null
}

const mountRefresh = async () => {
  const client = createTestQueryClient()
  const invalidated: unknown[] = []
  const invalidate = client.invalidateQueries.bind(client)
  spyOn(client, 'invalidateQueries').mockImplementation((filters) => {
    invalidated.push(filters?.queryKey)
    return invalidate(filters)
  })
  const { createRoot } = await import('react-dom/client')
  const { QueryClientProvider } = await import('@tanstack/react-query')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  mounted.push(() => {
    root.unmount()
    container.remove()
  })
  const render = (props: { changed: ContextChange | undefined; turnEnds: number }) =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <RefreshHost changed={props.changed} turnEnds={props.turnEnds} />
        </QueryClientProvider>,
      ),
    )
  return { invalidated, render }
}

describe('useContextMirrorRefresh', () => {
  it('invalidates the listing and every changed file once', async () => {
    const { invalidated, render } = await mountRefresh()
    const changed = { seq: 4, paths: ['plan.md', 'sections/01.md'] }

    await render({ changed: undefined, turnEnds: 0 })
    await render({ changed, turnEnds: 0 })
    await render({ changed, turnEnds: 0 })

    expect(invalidated).toEqual([
      contextMirrorKey('ses-1'),
      contextFileKey({ sessionId: 'ses-1', path: 'plan.md' }),
      contextFileKey({ sessionId: 'ses-1', path: 'sections/01.md' }),
    ])
  })

  it('invalidates the listing and the open file when a turn ends', async () => {
    const { invalidated, render } = await mountRefresh()

    await render({ changed: undefined, turnEnds: 0 })
    await render({ changed: undefined, turnEnds: 1 })
    await render({ changed: undefined, turnEnds: 1 })

    expect(invalidated).toEqual([contextMirrorKey('ses-1'), contextFilesKey('ses-1')])
  })
})
