import { describe, expect, it } from 'bun:test'
import React from 'react'

import type { SessionWakeInput } from '@dltech/atlas-protocol'

import { deferred, mountProbe } from '../../ui/hooks/__tests__/mention-reader-fixture'
import type { SessionApi } from '../session-api'
import { EPodWake, useSessionWake, type PodWake } from '../use-session-wake'

const SESSION_ID = 'session-one'

type Probe = { wake: PodWake | null }

function Screen(props: {
  probe: Probe
  api: Pick<SessionApi, 'wakePod'>
  live: boolean
}): React.ReactNode {
  const wake = useSessionWake({ api: props.api, sessionId: SESSION_ID, live: props.live })
  props.probe.wake = wake
  return <text>{wake.state}</text>
}

const wakeOf = (probe: Probe): PodWake => {
  if (probe.wake === null) throw new Error('the wake hook never mounted')
  return probe.wake
}

const probing = async (api: Pick<SessionApi, 'wakePod'>, live = true) => {
  const probe: Probe = { wake: null }
  const mounted = await mountProbe<Probe>({
    render: (state) => <Screen probe={state} api={api} live={live} />,
    props: probe,
  })
  return { mounted, probe }
}

describe('useSessionWake', () => {
  it('stays waking until the pod is live, with no client deadline', async () => {
    const api: Pick<SessionApi, 'wakePod'> = { wakePod: async () => ({ state: 'waking' }) }
    const { mounted, probe } = await probing(api, false)

    try {
      await mounted.act(() => wakeOf(probe).handleWake())
      expect(wakeOf(probe).state).toBe(EPodWake.Waking)
      await mounted.act(() => new Promise((resolve) => setTimeout(resolve, 20)))
      expect(wakeOf(probe).state).toBe(EPodWake.Waking)
    } finally {
      await mounted.done()
    }
  })

  it('fails only when the wake request itself is refused', async () => {
    const api: Pick<SessionApi, 'wakePod'> = {
      wakePod: async () => {
        throw new Error('network down')
      },
    }
    const { mounted, probe } = await probing(api, false)

    try {
      await mounted.act(() => wakeOf(probe).handleWake())
      expect(wakeOf(probe).state).toBe(EPodWake.Failed)
    } finally {
      await mounted.done()
    }
  })

  it('presses the provider again after an Agent37 failure', async () => {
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
