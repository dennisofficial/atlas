import { describe, expect, it } from 'bun:test'

import type { ControlPlane } from '@dltech/atlas-control'

import { BRIEF, flush, rigOf, roomOf, spawnInStep } from './spawn-step-rig'

const deferred = <T>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

const gatedPlaneOf = (plane: ControlPlane) => {
  const entered = deferred<true>()
  const open = deferred<true>()
  const gated = new Proxy(plane, {
    get: (target, property, receiver) => {
      if (property !== 'post') return Reflect.get(target, property, receiver)
      return async (args: Parameters<ControlPlane['post']>[0]) => {
        if (!args.payload.includes('"agent-ended"')) return target.post(args)
        entered.resolve(true)
        await open.promise
        return target.post(args)
      }
    },
  })
  return { plane: gated, entered: entered.promise, release: () => open.resolve(true) }
}

const within = async (args: { done: Promise<true>; ms: number }): Promise<boolean> =>
  await Promise.race([
    args.done.then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), args.ms)),
  ])

describe('the sub-agent room while an ending posts', () => {
  it('counts a child as finished once its ending is posted, before its pump exits', async () => {
    const { plane, parent, epoch } = await rigOf()
    const gated = gatedPlaneOf(plane)
    const room = roomOf({ plane: gated.plane, parent, epoch })

    await spawnInStep(() =>
      room.spawn({ agentType: 'general-purpose', intent: 'probe', prompt: BRIEF }),
    )
    expect(await within({ done: gated.entered, ms: 10_000 })).toBe(true)

    expect(room.hasRunning()).toBe(true)
    expect(room.runningAgents()).toEqual([])

    gated.release()
    await flush()
    expect(room.runningAgents()).toEqual([])
  }, 30_000)
})
