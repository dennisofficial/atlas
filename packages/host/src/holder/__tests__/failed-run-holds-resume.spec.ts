import { describe, expect, it } from 'bun:test'

import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import {
  EProviderFailureKind,
  EProviderFailureScope,
  EProviderRetry,
  type RecordEvent,
} from '@dltech/atlas-core'

import { DRAIN_IN_FLIGHT_CAP_MS } from '../drain-cap'
import { flushUntil, makeRig, seedSession, SESSION, THREAD_ID, type HolderRig } from './holder-rig'

const CALL_ID = 'c1'
const STEPS = (): readonly ScriptedModelStep[] => [
  { calls: [{ callId: CALL_ID, name: 'bash', input: { command: 'echo run >> runs' } }] },
  { throws: new Error('usage limit reached') },
  { text: 'after the retry' },
]

const rateLimited = ({ message }: { message: string }) => ({
  kind: EProviderFailureKind.RateLimited,
  scope: EProviderFailureScope.Route,
  retry: EProviderRetry.Never,
  message,
})

const eventsOf = async (rig: HolderRig): Promise<RecordEvent[]> =>
  (await rig.plane.readEvents({ threadId: THREAD_ID, afterSeq: 0, limit: 400, visible: false }))
    .events

const countOf = (events: readonly RecordEvent[], type: string): number =>
  events.filter((event) => event.type === type).length

const failedOnce = async (rig: HolderRig): Promise<void> => {
  expect(
    await flushUntil({
      check: async () => countOf(await eventsOf(rig), 'run-failed') === 1,
      clock: rig.clock,
      advanceMs: 60_000,
      attempts: 200,
    }),
  ).toBe(true)
  await rig.flush()
}

const idleFor = async (args: { rig: HolderRig; minutes: number }): Promise<void> => {
  for (let i = 0; i < args.minutes; i += 1) {
    args.rig.clock.advance(60_000)
    await args.rig.flush()
  }
}

const handOff = async (rig: HolderRig): Promise<void> => {
  const draining = rig.holder.drain()
  await rig.flush()
  rig.clock.advance(DRAIN_IN_FLIGHT_CAP_MS)
  await draining
}

const answered = async (rig: HolderRig): Promise<boolean> =>
  countOf(await eventsOf(rig), 'assistant-said') === 1

const failTheTurn = async (): Promise<HolderRig> => {
  const model = new ScriptedModel(STEPS())
  const rig = await makeRig({ model: () => model, normalizeFailure: rateLimited })
  await seedSession(rig)
  await rig.post('do the work')
  await rig.holder.start()
  await rig.wake()
  await failedOnce(rig)
  return rig
}

const answers = async (rig: HolderRig): Promise<void> => {
  expect(
    await flushUntil({
      check: async () => await answered(rig),
      clock: rig.clock,
      advanceMs: 60_000,
      attempts: 200,
    }),
  ).toBe(true)
}

describe('a run that failed on a usage limit', () => {
  it('starts no other turn in the holder that saw the failure', async () => {
    const rig = await failTheTurn()
    await idleFor({ rig, minutes: 50 })

    const events = await eventsOf(rig)
    expect(countOf(events, 'turn-started')).toBe(1)
    expect(countOf(events, 'run-failed')).toBe(1)
    expect(events.filter((event) => event.type === 'assistant-said')).toEqual([])
    rig.holder.discard()
  }, 20_000)

  it('starts no turn when a fresh holder takes the session over', async () => {
    const rig = await failTheTurn()
    await handOff(rig)

    const fresh = await makeRig({
      model: () => new ScriptedModel(STEPS()),
      normalizeFailure: rateLimited,
      plane: rig.plane,
      store: rig.store,
      bus: rig.bus,
      clock: rig.clock,
      daemon: rig.daemon,
    })
    await fresh.holder.start()
    await fresh.wake()
    await idleFor({ rig: fresh, minutes: 50 })

    expect(countOf(await eventsOf(fresh), 'turn-started')).toBe(1)
    fresh.holder.discard()
    rig.holder.discard()
  }, 20_000)

  it('resumes the turn on a retry without dispatching the settled call again', async () => {
    const rig = await failTheTurn()
    await rig.plane.post({ sessionId: SESSION, kind: 'retry', payload: '{}' })
    await rig.wake()
    await answers(rig)

    const events = await eventsOf(rig)
    expect(countOf(events, 'turn-started')).toBe(2)
    expect(
      events.filter((event) => event.type === 'tool-dispatched' && event.callId === CALL_ID),
    ).toHaveLength(1)
    expect(events.filter((event) => event.type === 'assistant-said')).toMatchObject([
      { parts: [{ type: 'text', text: 'after the retry' }] },
    ])
    rig.holder.discard()
  }, 20_000)

  it('starts a new turn when the operator sends a message', async () => {
    const rig = await failTheTurn()
    await rig.post('go on')
    await rig.wake()
    await answers(rig)

    const events = await eventsOf(rig)
    expect(countOf(events, 'turn-started')).toBe(2)
    expect(events.filter((event) => event.type === 'user-said')).toMatchObject([
      { text: 'do the work' },
      { text: 'go on' },
    ])
    rig.holder.discard()
  }, 20_000)
})
