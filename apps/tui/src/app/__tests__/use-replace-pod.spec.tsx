import { describe, expect, it } from 'bun:test'
import React from 'react'

import type { SessionCommandInput } from '@dltech/atlas-protocol'

import { mountProbe } from '../../ui/hooks/__tests__/mention-reader-fixture'
import type { SessionApi } from '../session-api'
import { type ReplacePodControl, useReplacePod } from '../use-replace-pod'

type Probe = { replace: ReplacePodControl | null }

const noProblem = (): void => undefined

function Screen(props: { probe: Probe; api: Pick<SessionApi, 'runCommand'> }): React.ReactNode {
  const replace = useReplacePod({ api: props.api, sessionId: 's1', onProblem: noProblem })
  props.probe.replace = replace
  return <text>{replace.confirming ? 'confirming' : 'idle'}</text>
}

const controlOf = (probe: Probe): ReplacePodControl => {
  if (probe.replace === null) throw new Error('the replace hook never mounted')
  return probe.replace
}

const probing = async () => {
  const calls: SessionCommandInput[] = []
  const api: Pick<SessionApi, 'runCommand'> = {
    runCommand: async (input) => {
      calls.push(input)
      return {}
    },
  }
  const probe: Probe = { replace: null }
  const mounted = await mountProbe<Probe>({
    render: (state) => <Screen probe={state} api={api} />,
    props: probe,
  })
  return { mounted, probe, calls }
}

describe('the replace pod confirm', () => {
  it('sends replace-pod once when the operator presses y', async () => {
    const { mounted, probe, calls } = await probing()
    try {
      await mounted.act(() => controlOf(probe).handleOpen())
      expect(controlOf(probe).confirming).toBe(true)
      await mounted.act(() => {
        controlOf(probe).handleKey({ name: 'y' })
      })
      await mounted.act(() => {
        controlOf(probe).handleKey({ name: 'y' })
      })
      expect(calls).toEqual([{ sessionId: 's1', name: 'replace-pod', args: { confirmed: true } }])
      expect(controlOf(probe).confirming).toBe(false)
    } finally {
      await mounted.done()
    }
  })

  it('sends nothing when the operator presses esc', async () => {
    const { mounted, probe, calls } = await probing()
    try {
      await mounted.act(() => controlOf(probe).handleOpen())
      await mounted.act(() => {
        controlOf(probe).handleKey({ name: 'escape' })
      })
      expect(calls).toEqual([])
      expect(controlOf(probe).confirming).toBe(false)
    } finally {
      await mounted.done()
    }
  })

  it('leaves keys alone while closed', async () => {
    const { mounted, probe } = await probing()
    try {
      expect(controlOf(probe).handleKey({ name: 'y' })).toBe(false)
    } finally {
      await mounted.done()
    }
  })
})
