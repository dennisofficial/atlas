import { writeFileSync } from 'node:fs'

import { ESandboxWakeState, ETurnOutcome } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import type { HostProcess } from '../../testing/fault-rig'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import {
  modelRequestsOf,
  ofType,
  recordOf,
  releaseWake,
  requestsFileOf,
  wakeKnobsOf,
  wakesOf,
  waitForWakeStates,
} from './sandbox-wake-support'

const REQUESTS = requestsFileOf('sandbox-wake')
const KNOBS = wakeKnobsOf(REQUESTS)
const REPLY = 'woke and answered'

const modelCalls = (ctx: HandoffContext): number =>
  modelRequestsOf({ file: REQUESTS, sessionId: ctx.sessionId })

const expectOneAnswer = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the turn to end',
    check: async () => ofType(await recordOf(ctx), 'turn-ended').length >= 1,
    timeoutMs: 60_000,
  })
  const events = await recordOf(ctx)
  expect(ofType(events, 'turn-ended')).toHaveLength(1)
  expect(ofType(events, 'turn-ended')[0]).toMatchObject({ outcome: ETurnOutcome.Completed })
  expect(ofType(events, 'turn-started')).toHaveLength(1)
  expect(
    ofType(events, 'assistant-said').filter((event) => JSON.stringify(event).includes(REPLY)),
  ).toHaveLength(1)
  const wakes = await wakesOf(ctx)
  expect(wakes.at(-1)?.state).toBe(ESandboxWakeState.Ready)
  expect(wakes.slice(0, -1).every((wake) => wake.state === ESandboxWakeState.Interrupted)).toBe(
    true,
  )
}

describeHandoff({
  name: 'a turn waits on the sandbox wake and records it',
  prompt: 'answer once the sandbox is up',
  knobs: KNOBS,

  takeOverScripts({ sessionId }) {
    return { [sessionId]: [{ text: REPLY }] }
  },

  async start(ctx): Promise<HostProcess> {
    writeFileSync(REQUESTS, '')
    ctx.path('wake-gate')
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: { [ctx.sessionId]: [{ text: 'host a answered before the wake ended' }] },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitForWakeStates({
      ctx,
      what: 'host A to announce the wake it is waiting on',
      states: [ESandboxWakeState.Waking],
    })
    expect(modelCalls(ctx)).toBe(0)
    return hostA
  },

  async inFlight(ctx) {
    await waitForWakeStates({
      ctx,
      what: 'host B to record its own wake after the earlier one folds as interrupted',
      states: [ESandboxWakeState.Interrupted, ESandboxWakeState.Waking],
      timeoutMs: 60_000,
    })
    expect(modelCalls(ctx)).toBe(0)
    expect(ofType(await recordOf(ctx), 'turn-ended')).toHaveLength(0)
  },

  async release(ctx) {
    releaseWake({ ctx })
  },

  settled: expectOneAnswer,

  async runs(ctx) {
    return modelCalls(ctx)
  },

  async interrupted(ctx) {
    await waitForWakeStates({
      ctx,
      what: 'the new holder to record its own wake after the pod restarted',
      states: [ESandboxWakeState.Interrupted, ESandboxWakeState.Waking],
      timeoutMs: 60_000,
    })
    expect(modelCalls(ctx)).toBe(0)
    releaseWake({ ctx })
    await expectOneAnswer(ctx)
  },
})
