import { EResourceRefresh, EResourceWait, ESpan } from '@dltech/atlas-observability'
import { RecordingTracer, type RecordedSpan } from '@dltech/atlas-observability/testing'
import { describe, expect, it } from 'bun:test'

import { pluginResourcesHook } from '../plugin-resources'
import { DIRECTORY, rig, skillsOf, THREAD } from './plugin-resources-rig'

const HOLD_MS = 120

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const refreshesOf = (trace: RecordingTracer): RecordedSpan[] => trace.named(ESpan.ResourceRefresh)

describe('the plugin-resource refresh a turn does not start is its own trace', () => {
  it('records the initial refresh as a root span that holds its loads', async () => {
    const trace = new RecordingTracer()
    const turn = rig({ resources: [skillsOf([])], trace })

    turn.start()
    await turn.settled()

    const refreshes = refreshesOf(trace)
    expect(refreshes.map((span) => span.fields)).toEqual([{ reason: EResourceRefresh.Initial }])
    expect(refreshes[0]?.parent).toBeUndefined()
    const loads = trace.named(ESpan.ResourceLoad)
    expect(loads.map((span) => span.fields.resource)).toEqual(['skills'])
    expect(loads.every((span) => span.parent === refreshes[0])).toBe(true)
    expect(trace.named(ESpan.ResourceStatus).every((span) => span.parent === refreshes[0])).toBe(
      true,
    )
  })

  it('keeps the turn wait in the turn and the loads it waited for in the refresh', async () => {
    const trace = new RecordingTracer()
    const turn = rig({
      resources: [skillsOf([])],
      trace,
      beforeCall: async (op) => {
        if (op.op === 'watch.status') await sleep(HOLD_MS)
      },
    })
    turn.start()

    const hook = pluginResourcesHook({ sync: turn.sync })
    await trace.span({
      name: ESpan.Turn,
      root: true,
      run: () => hook.run({ threadId: THREAD, projectDirectory: DIRECTORY }),
    })

    const wait = trace
      .named(ESpan.ResourceWait)
      .find((span) => span.fields.waitFor === EResourceWait.InitialRefresh)
    expect(wait?.parent?.name).toBe(ESpan.Turn)
    expect(trace.named(ESpan.ResourceLoad)[0]?.parent?.name).toBe(ESpan.ResourceRefresh)
  })

  it('records a refresh after a daemon restart as a root span', async () => {
    const trace = new RecordingTracer()
    const turn = rig({ resources: [skillsOf([])], trace })
    turn.start()
    await turn.settled()

    turn.daemon.setInstance('instance-2')
    turn.reconnect(true)
    await turn.settled()

    expect(refreshesOf(trace).map((span) => span.fields.reason)).toEqual([
      EResourceRefresh.Initial,
      EResourceRefresh.Reconnect,
    ])
    expect(refreshesOf(trace).every((span) => span.parent === undefined)).toBe(true)
  })

  it('opens no root span for the refresh a closing turn starts', async () => {
    const trace = new RecordingTracer()
    const turn = rig({ resources: [skillsOf([])], trace })
    turn.start()
    await turn.settled()
    trace.spans.length = 0

    await trace.span({ name: ESpan.Turn, root: true, run: () => turn.closed() })

    expect(refreshesOf(trace)).toEqual([])
    expect(
      trace.named(ESpan.ResourceStatus).every((span) => span.parent?.name === ESpan.Turn),
    ).toBe(true)
  })
})
