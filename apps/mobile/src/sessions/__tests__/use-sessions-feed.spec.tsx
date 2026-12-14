import { GlobalRegistrator } from '@happy-dom/global-registrator'
import type { SessionSummary } from '@dltech/atlas-protocol'
import { afterAll, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test'
import { act, useEffect } from 'react'

import { projects, summaryOf } from './session-summary-fixtures'

let rows: readonly SessionSummary[] | undefined
const listeners = new Set<() => void>()

const push = (next: readonly SessionSummary[]): void => {
  rows = next
  for (const listener of [...listeners]) listener()
}

mock.module('expo-router', () => ({
  useFocusEffect: (callback: () => void): void => {
    useEffect(callback, [callback])
  },
}))

const api = {}

mock.module('../../auth/auth-provider', () => ({ useAuth: () => ({ api }) }))

mock.module('../../thread/session/session-cache', () => ({
  sessionLog: () => ({
    listSessions: async () => [],
    deleteSession: async () => undefined,
  }),
}))

mock.module('../../thread/session/session-stream', () => ({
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

const loaded = [
  summaryOf({ sessionId: 'ses_1', title: 'Pentester System Design' }),
  summaryOf({ sessionId: 'ses_2', title: 'Christmas Program Setup' }),
]

mock.module('../load-sessions', () => ({
  loadSessions: async () => ({ projects, sessions: loaded }),
}))

const { useSessions } = await import('../use-sessions')
type TPartition = ReturnType<typeof useSessions>['partition']

const copyOf = (source: readonly SessionSummary[]): SessionSummary[] =>
  source.map((entry) => structuredClone(entry))

describe('useSessions across session feed ticks', () => {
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
    let partition: TPartition | null = null
    let renders = 0
    const Probe = () => {
      renders += 1
      partition = useSessions().partition
      return null
    }
    const root = createRoot(document.createElement('div'))
    await act(async () => {
      root.render(<Probe />)
    })
    await act(async () => undefined)
    return {
      partition: () => {
        if (partition === null) throw new Error('the sessions hook is not rendered')
        return partition
      },
      renders: () => renders,
      tick: async (next: readonly SessionSummary[]) => {
        await act(async () => {
          push(next)
        })
      },
      unmount: async () => {
        await act(async () => root.unmount())
      },
    }
  }

  it('keeps the partition when a tick repeats every row field for field', async () => {
    const mounted = await mount()
    await mounted.tick(copyOf(loaded))
    const settled = mounted.partition()
    const renders = mounted.renders()

    await mounted.tick(copyOf(loaded))

    expect(mounted.partition()).toBe(settled)
    expect(mounted.renders()).toBe(renders)
    await mounted.unmount()
  })

  it('rebuilds the partition when a row changed and leaves every row alone when none did', async () => {
    const mounted = await mount()
    await mounted.tick(copyOf(loaded))
    const settled = mounted.partition()

    const changed = copyOf(loaded)
    changed[1] = { ...(changed[1] as SessionSummary), title: 'Christmas Program Setup v2' }
    await mounted.tick(changed)

    expect(mounted.partition()).not.toBe(settled)
    expect(mounted.partition().groups[0]?.sessions[1]?.title).toBe('Christmas Program Setup v2')
    await mounted.unmount()
  })
})
