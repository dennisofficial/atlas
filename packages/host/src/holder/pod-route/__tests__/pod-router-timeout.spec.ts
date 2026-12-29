import { describe, expect, it } from 'bun:test'

import type { CallOp, PodCallRequest } from '@dltech/atlas-protocol'

import { createMemoryPodCallHub } from '../../../testing/memory-pod-call-bus'
import type { PodCallBus } from '../../pod-call-port'
import { PodCalls } from '../../pod-calls'
import type { SessionRuntime } from '../../ports'
import { PodCallResponder } from '../pod-call-responder'
import { fakePlaneOf } from './pod-route-fakes'
import { SESSION, STAT_OK, makeRouter, runtimeOf } from './pod-router-rig'

const OP: CallOp = { op: 'stat', path: 'a.ts' }

const FIRST_HOLDER = 7
const NEXT_HOLDER = 8

const never = (): Promise<unknown> => new Promise(() => undefined)

const planeMovingToNextHolder = () =>
  fakePlaneOf(
    { holderHostId: FIRST_HOLDER, wantsHolder: true },
    {
      reads: [
        { holderHostId: FIRST_HOLDER, wantsHolder: true, live: true },
        { holderHostId: FIRST_HOLDER, wantsHolder: true, live: true },
        { holderHostId: NEXT_HOLDER, wantsHolder: true, live: true },
      ],
    },
  )

const serveFrom = (args: {
  bus: PodCallBus
  hostId: number
  runtime: SessionRuntime
  opTimeoutMs?: number
}): void => {
  const { demand, clock } = makeRouter({
    plane: fakePlaneOf({ holderHostId: args.hostId, wantsHolder: true }),
    runtime: args.runtime,
  })
  new PodCallResponder({
    calls: new PodCalls({
      held: () => args.runtime,
      ...(args.opTimeoutMs === undefined ? {} : { timeoutMs: args.opTimeoutMs }),
    }),
    demand,
    bus: args.bus,
    hostId: () => args.hostId,
    runtimeOpen: () => true,
    holds: () => true,
    timers: clock,
  }).start()
}

const targetsSeenBy = (bus: PodCallBus): number[] => {
  const targets: number[] = []
  bus.onRequest((request: PodCallRequest) => targets.push(request.targetHostId))
  return targets
}

describe('a forwarded pod call that times out', () => {
  it('asks the new holder when the first one never answers', async () => {
    const hub = createMemoryPodCallHub()
    const targets = targetsSeenBy(hub.bus())
    serveFrom({
      bus: hub.bus(),
      hostId: NEXT_HOLDER,
      runtime: runtimeOf({ invoke: async () => STAT_OK }),
    })
    const { router } = makeRouter({
      plane: planeMovingToNextHolder(),
      bus: hub.bus(),
      callTimeoutMs: 20,
    })

    const outcome = await router.invoke({ sessionId: SESSION, op: OP, waitForHolder: true })

    expect(outcome).toEqual({ state: 'ok', result: STAT_OK })
    expect(targets).toEqual([FIRST_HOLDER, NEXT_HOLDER])
  })

  it('asks the new holder when the op timed out on the first one', async () => {
    const hub = createMemoryPodCallHub()
    const targets = targetsSeenBy(hub.bus())
    serveFrom({
      bus: hub.bus(),
      hostId: FIRST_HOLDER,
      runtime: runtimeOf({ invoke: never }),
      opTimeoutMs: 5,
    })
    serveFrom({
      bus: hub.bus(),
      hostId: NEXT_HOLDER,
      runtime: runtimeOf({ invoke: async () => STAT_OK }),
    })
    const { router } = makeRouter({
      plane: planeMovingToNextHolder(),
      bus: hub.bus(),
      callTimeoutMs: 2_000,
    })

    const outcome = await router.invoke({ sessionId: SESSION, op: OP, waitForHolder: true })

    expect(outcome).toEqual({ state: 'ok', result: STAT_OK })
    expect(targets).toEqual([FIRST_HOLDER, NEXT_HOLDER])
  })

  it('raises the timeout when the retry times out too', async () => {
    const hub = createMemoryPodCallHub()
    const targets = targetsSeenBy(hub.bus())
    const { router } = makeRouter({
      plane: planeMovingToNextHolder(),
      bus: hub.bus(),
      callTimeoutMs: 5,
    })

    await expect(
      router.invoke({ sessionId: SESSION, op: OP, waitForHolder: true }),
    ).rejects.toThrow('timed out after 5ms')
    expect(targets).toEqual([FIRST_HOLDER, NEXT_HOLDER])
  })

  it('does not ask again when the caller aborts', async () => {
    const hub = createMemoryPodCallHub()
    const targets = targetsSeenBy(hub.bus())
    const plane = planeMovingToNextHolder()
    const { router } = makeRouter({ plane, bus: hub.bus(), callTimeoutMs: 2_000 })
    const controller = new AbortController()

    const pending = router.invoke({
      sessionId: SESSION,
      op: OP,
      waitForHolder: true,
      signal: controller.signal,
    })
    setTimeout(() => controller.abort(), 5)

    await expect(pending).rejects.toThrow('was aborted')
    expect(targets).toEqual([FIRST_HOLDER])
    expect(plane.calls.reads).toBe(2)
  })
})
