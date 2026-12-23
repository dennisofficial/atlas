import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { memorySessionLog } from '@dltech/atlas-client/stream'
import type { StreamSessionRow } from '@dltech/atlas-protocol'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import { reactNativeMock } from '../../__tests__/react-native-mock'

let rows: readonly StreamSessionRow[] | undefined
const listeners = new Set<() => void>()

const push = (next: readonly StreamSessionRow[]): void => {
  rows = next
  for (const listener of [...listeners]) listener()
}

const api = {}

mock.module('react-native', reactNativeMock)

mock.module('../../../auth/auth-provider', () => ({
  useAuth: () => ({ api, user: { id: 'u1' } }),
}))

const { memorySyncKv } = await import('../../../storage/sync-kv')
const kv = memorySyncKv()
mock.module('../../../storage/device-sync-kv', () => ({ deviceSyncKv: () => kv }))

mock.module('../session-stream', () => ({
  sessionLog: () => memorySessionLog(),
  sessionStream: () => ({
    followSessions: () => ({
      getSnapshot: () => rows,
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
      close: () => listeners.clear(),
    }),
  }),
}))

const { useSessionRows } = await import('../use-session-rows')

const row = (overrides: Partial<StreamSessionRow> = {}): StreamSessionRow => ({
  sessionId: 'ses_1',
  projectId: 'atlas',
  title: 'Pentester System Design',
  naming: false,
  mainThreadId: 'thr_1',
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt: '2026-12-12T08:00:00.000Z',
  updatedAt: '2026-12-12T09:00:00.000Z',
  archivedAt: null,
  ...overrides,
})

const copyOf = (source: readonly StreamSessionRow[]): StreamSessionRow[] =>
  source.map((entry) => structuredClone(entry))

describe('useSessionRows across session feed ticks', () => {
  beforeEach(() => {
    rows = undefined
    listeners.clear()
  })

  beforeAll(() => {
    GlobalRegistrator.register()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterAll(async () => {
    await GlobalRegistrator.unregister()
  })

  const mount = async () => {
    const { createRoot } = await import('react-dom/client')
    let held: readonly StreamSessionRow[] | undefined
    let renders = 0
    const Probe = () => {
      renders += 1
      held = useSessionRows()
      return null
    }
    const root = createRoot(document.createElement('div'))
    await act(async () => {
      root.render(<Probe />)
    })
    return {
      rows: () => held,
      renders: () => renders,
      tick: async (next: readonly StreamSessionRow[]) => {
        await act(async () => {
          push(next)
        })
      },
      unmount: async () => {
        await act(async () => root.unmount())
      },
    }
  }

  it('leaves the session screen alone when a tick repeats its own row', async () => {
    const mounted = await mount()
    const first = [row(), row({ sessionId: 'ses_2', title: 'Christmas Program Setup' })]
    await mounted.tick(first)
    const heldRows = mounted.rows()
    const renders = mounted.renders()

    await mounted.tick(copyOf(first))

    expect(mounted.rows()).toBe(heldRows)
    expect(mounted.renders()).toBe(renders)
    await mounted.unmount()
  })

  it('hands over a new list when one row changed', async () => {
    const mounted = await mount()
    const first = [row(), row({ sessionId: 'ses_2', title: 'Christmas Program Setup' })]
    await mounted.tick(first)
    const heldRows = mounted.rows()

    const changed = copyOf(first)
    changed[1] = { ...(changed[1] as StreamSessionRow), updatedAt: '2026-12-12T09:30:00.000Z' }
    await mounted.tick(changed)

    expect(mounted.rows()).not.toBe(heldRows)
    expect(mounted.rows()?.[0]).toBe(heldRows?.[0] as StreamSessionRow)
    await mounted.unmount()
  })
})
