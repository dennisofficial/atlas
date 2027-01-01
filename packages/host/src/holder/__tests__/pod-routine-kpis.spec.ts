import { describe, expect, it } from 'bun:test'
import { EKpiBetter } from '@dltech/atlas-core'

import { podControlOf, type PodControlClient } from '../pod-control'
import { THREAD, THREAD_ID } from './holder-rig'

const recording = () => {
  const calls: unknown[] = []
  const record = (action: string) => async (args: object) => {
    calls.push({ action, ...args })
    return undefined as never
  }
  const kpis: PodControlClient['routines']['kpis'] = {
    list: record('list'),
    define: record('define'),
    change: record('change'),
    record: record('record'),
    remove: record('remove'),
  }
  return { calls, client: { routines: { kpis } } as unknown as PodControlClient }
}

const definition = { key: 'latency', label: 'Latency', better: EKpiBetter.Lower }

describe('podControlOf routine KPIs', () => {
  it('names every write with a step key, and no read', async () => {
    const { calls, client } = recording()
    const steps: string[] = []
    const control = podControlOf({
      client,
      threadId: THREAD_ID,
      step: async (call) => {
        steps.push(call.op)
        return { key: `call-1.${call.op}`, replayed: false }
      },
    })

    await control.routines.kpis.list({})
    await control.routines.kpis.define(definition)
    await control.routines.kpis.change({ key: 'latency', target: null })
    await control.routines.kpis.record({ key: 'latency', value: 12 })
    await control.routines.kpis.remove({ routineId: 'r2', key: 'latency' })

    expect(steps).toEqual([
      'routineKpis.define',
      'routineKpis.change',
      'routineKpis.record',
      'routineKpis.remove',
    ])
    expect(calls).toEqual([
      { action: 'list', threadId: THREAD },
      {
        action: 'define',
        threadId: THREAD,
        stepKey: 'call-1.routineKpis.define',
        ...definition,
      },
      {
        action: 'change',
        threadId: THREAD,
        stepKey: 'call-1.routineKpis.change',
        key: 'latency',
        target: null,
      },
      {
        action: 'record',
        threadId: THREAD,
        stepKey: 'call-1.routineKpis.record',
        key: 'latency',
        value: 12,
      },
      {
        action: 'remove',
        threadId: THREAD,
        stepKey: 'call-1.routineKpis.remove',
        routineId: 'r2',
        key: 'latency',
      },
    ])
  })

  it('rejects with the documented message when the session has no client', async () => {
    const control = podControlOf({ client: undefined, threadId: THREAD_ID })

    await expect(control.routines.kpis.list({})).rejects.toThrow(
      'this session cannot reach the control plane',
    )
    await expect(control.routines.kpis.record({ key: 'a', value: 1 })).rejects.toThrow(
      'this session cannot reach the control plane',
    )
  })
})
