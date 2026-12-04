import { describe, expect, it } from 'bun:test'
import React from 'react'

import type { SessionWakeInput } from '@dltech/atlas-protocol'

import { deferred, mountProbe } from '../../ui/hooks/__tests__/mention-reader-fixture'
import type { SessionApi } from '../session-api'
import { EPodWake, WAKE_TIMEOUT_MS, useSessionWake, type PodWake } from '../use-session-wake'

const SESSION_ID = 'session-one'

type Probe = { wake: PodWake | null }

function Screen(props: { probe: Probe; api: Pick<SessionApi, 'wakePod'> }): React.ReactNode {
  const wake = useSessionWake({
    api: props.api,
    sessionId: SESSION_ID,
    live: true,
    timeoutMs: WAKE_TIMEOUT_MS,
  })
  props.probe.wake = wake
  return <text>{wake.state}</text>
}

const wakeOf = (probe: Probe): PodWake => {
  if (probe.wake === null) throw new Error('the wake hook never mounted')
  return probe.wake
}

const probing = async (api: Pick<SessionApi, 'wakePod'>) => {
  const probe: Probe = { wake: null }
  const mounted = await mountProbe<Probe>({
    render: (state) => <Screen probe={state} api={api} />,
    props: probe,
  })
  return { mounted, probe }
}

describe('useSessionWake', () => {
  it('presses the provider again after an Agent37 failure, before the wake timeout', async () => {
    const calls: SessionWakeInput[] = []
    const api: Pick<SessionApi, 'wakePod'> = {
      wakePod: async (input) => {
        calls.push(input)
        return { state: 'waking' }
      },
    }
    const { mounted, probe } = await probing(api)

    try {
      await mounted.act(() => wakeOf(probe).handleWake())
      expect(calls).toHaveLength(1)
      expect(wakeOf(probe).state).toBe(EPodWake.Asleep)

      await mounted.act(() => wakeOf(probe).handleWake())
      expect(calls).toEqual([{ sessionId: SESSION_ID }, { sessionId: SESSION_ID }])
      expect(wakeOf(probe).state).toBe(EPodWake.Asleep)
    } finally {
      await mounted.done()
    }
  })

  it('holds the second press while a wake call is still unanswered', async () => {
    const calls: SessionWakeInput[] = []
    const answer = deferred<{ state: 'waking' }>()
    const api: Pick<SessionApi, 'wakePod'> = {
      wakePod: async (input) => {
        calls.push(input)
        return answer.promise
      },
    }
    const { mounted, probe } = await probing(api)

    try {
      await mounted.act(() => wakeOf(probe).handleWake())
      await mounted.act(() => wakeOf(probe).handleWake())
      expect(calls).toHaveLength(1)

      answer.resolve({ state: 'waking' })
      await mounted.act(async () => {
        await answer.promise
      })
      await mounted.act(() => wakeOf(probe).handleWake())
      expect(calls).toHaveLength(2)
    } finally {
      await mounted.done()
    }
  })
})
