import { describe, expect, it } from 'bun:test'

import type { ControlPlane } from '@dltech/atlas-control'
import { SequentialIds, ScriptedModel } from '@dltech/atlas-agent/testing'
import { toRunId } from '@dltech/atlas-core'

import type { HeldRotationRecord } from '../../rotation'
import { HeldRotation } from '../../rotation'
import { EIntakeScope } from '../../intake-scope'
import { InboxIntake } from '../../inbox-intake'
import { BRIEF, PARENT, SESSION, flush, ofType, rigOf, roomOf, spawnInStep } from './spawn-step-rig'
import type { CrewRoom } from '../crew-room'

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

const gatedCheckpointPlaneOf = (plane: ControlPlane) => {
  const entered = deferred<true>()
  const open = deferred<true>()
  const gated = new Proxy(plane, {
    get: (target, property, receiver) => {
      if (property !== 'writeCheckpoint') return Reflect.get(target, property, receiver)
      return async (args: Parameters<ControlPlane['writeCheckpoint']>[0]) => {
        entered.resolve(true)
        await open.promise
        return target.writeCheckpoint(args)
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

const rotationOf = (args: { parent: Parameters<typeof roomOf>[0]['parent']; room: CrewRoom }) =>
  new HeldRotation({
    record: () =>
      ({
        threadId: PARENT,
        eventCache: () => ({
          ...args.parent.record.eventCache(),
          loopsReady: async () => undefined,
        }),
        append: args.parent.record.append,
      }) as unknown as HeldRotationRecord,
    runtime: () => ({
      model: new ScriptedModel([{ text: 'the brief' }]),
      rotation: { autoRotateAtPercent: 85 },
    }),
    ids: new SequentialIds(),
    runningAgents: () => args.room.runningAgents(),
    turnRunning: () => false,
    draining: () => false,
  })

const intakeOf = (args: {
  plane: ControlPlane
  parent: Parameters<typeof roomOf>[0]['parent']
  rotation: HeldRotation
}) =>
  new InboxIntake({
    plane: args.plane,
    sessionId: SESSION,
    record: args.parent.record,
    threadId: PARENT,
    runId: () => toRunId('run-intake'),
    scope: EIntakeScope.Main,
    rotation: args.rotation,
  })

const seedPending = async (parent: Parameters<typeof roomOf>[0]['parent']) =>
  await parent.record.append({
    threadId: PARENT,
    runId: toRunId('run-seed'),
    drafts: [
      { type: 'user-said', text: 'do the work' },
      {
        type: 'assistant-said',
        parts: [{ type: 'text', text: 'work so far' }],
        usage: { inputTokens: 950, outputTokens: 0, contextWindow: 1_000 },
      },
      {
        type: 'rotation-pending',
        agents: [{ agentId: 'agent-1', agentType: 'general-purpose', intent: 'probe' }],
        auto: { percent: 95 },
      },
    ],
  })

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

  it('rotates before the ending of a child that still holds its checkpoint flush', async () => {
    const { plane, parent, epoch } = await rigOf()
    const gated = gatedCheckpointPlaneOf(plane)
    const room = roomOf({ plane: gated.plane, parent, epoch })
    await seedPending(parent)

    await spawnInStep(() =>
      room.spawn({ agentType: 'general-purpose', intent: 'probe', prompt: BRIEF }),
    )
    expect(await within({ done: gated.entered, ms: 20_000 })).toBe(true)
    expect(room.hasRunning()).toBe(true)
    expect(room.runningAgents()).toEqual([])

    const rotation = rotationOf({ parent, room })
    await intakeOf({ plane, parent, rotation }).prepare()

    const rotated = ofType(parent.events, 'rotated')
    const ended = ofType(parent.events, 'agent-ended')
    expect(rotated).toHaveLength(1)
    expect(ended).toHaveLength(1)
    expect(rotated[0]?.seq).toBeLessThan(ended[0]?.seq ?? 0)

    gated.release()
    await flush()
  }, 40_000)
})
