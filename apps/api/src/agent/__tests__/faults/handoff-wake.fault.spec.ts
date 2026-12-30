import { writeFileSync } from 'node:fs'

import { ESandboxWakeOutcome, ESandboxWakeState, ETurnOutcome } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import type { HostProcess } from '../../testing/fault-rig'
import { callIdOf, expectEpochsOrdered, isDoneResult } from './fault-support'
import {
  modelRequestsOf,
  ofType,
  recordOf,
  releaseWake,
  requestsFileOf,
  wakeKnobsOf,
  wakesOf,
  waitForWakeStates,
  WAKE_GATE,
} from './sandbox-wake-support'

const CALL_ID = 'c1'
const REQUESTS = requestsFileOf('wake-call')
const KNOBS = wakeKnobsOf(REQUESTS)
const HOST_A_TEXT = 'host a finished'
const HOST_B_TEXT = 'host b finished'
const LONG_PENDING_MS = 6_000
const PENDING_CHECK_MS = 500

const scriptOf = (args: { ctx: HandoffContext; finished: string }) => [
  {
    calls: [
      {
        callId: CALL_ID,
        name: 'bash',
        input: {
          description: 'needs the pod',
          command: `echo run >> ${args.ctx.path('runs')}; echo done`,
        },
      },
    ],
  },
  { text: args.finished },
]

const modelCalls = (ctx: HandoffContext): number =>
  modelRequestsOf({ file: REQUESTS, sessionId: ctx.sessionId })

const callRowsOf = async (ctx: HandoffContext, type: string) =>
  (await ctx.record()).filter((row) => row.type === type && callIdOf(row) === CALL_ID)

const saidCountOf = async (ctx: HandoffContext, text: string): Promise<number> =>
  ofType(await recordOf(ctx), 'assistant-said').filter((event) =>
    JSON.stringify(event).includes(text),
  ).length

const expectNoFailure = async (ctx: HandoffContext): Promise<void> => {
  const events = await recordOf(ctx)
  const failedWakes = ofType(events, 'sandbox-wake-ended').filter(
    (event) => event.failure !== undefined || event.outcome === ESandboxWakeOutcome.Failed,
  )
  expect(failedWakes).toEqual([])
  const failedTurns = ofType(events, 'turn-ended').filter(
    (event) => event.outcome === ETurnOutcome.Failed,
  )
  expect(failedTurns).toEqual([])
}

const expectWorkHeldByTheWake = async (ctx: HandoffContext): Promise<void> => {
  expect(modelCalls(ctx)).toBe(1)
  expect(await callRowsOf(ctx, 'tool-called')).toHaveLength(1)
  expect(await callRowsOf(ctx, 'tool-dispatched')).toHaveLength(0)
  expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(0)
  expect(ofType(await recordOf(ctx), 'turn-ended')).toEqual([])
  await expectNoFailure(ctx)
}

const waitForRestartedWake = async (ctx: HandoffContext): Promise<void> =>
  waitForWakeStates({
    ctx,
    what: 'the new holder to record its own wake after the earlier one folds as interrupted',
    states: [ESandboxWakeState.Interrupted, ESandboxWakeState.Waking],
    timeoutMs: 60_000,
  })

const expectWorkHeldByTheNewWake = async (ctx: HandoffContext): Promise<void> => {
  expect((await wakesOf(ctx)).map((wake) => wake.state)).toEqual([
    ESandboxWakeState.Interrupted,
    ESandboxWakeState.Waking,
  ])
  await expectWorkHeldByTheWake(ctx)
}

const expectWorkHeldThroughALongWake = async (ctx: HandoffContext): Promise<void> => {
  const until = Date.now() + LONG_PENDING_MS
  while (Date.now() < until) {
    await expectWorkHeldByTheNewWake(ctx)
    await Bun.sleep(PENDING_CHECK_MS)
  }
  await expectWorkHeldByTheNewWake(ctx)
}

const expectRanOnce = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the bash call to report its end and host B to answer',
    check: async () =>
      (await callRowsOf(ctx, 'tool-result')).filter(isDoneResult).length === 1 &&
      (await saidCountOf(ctx, HOST_B_TEXT)) === 1,
    timeoutMs: 60_000,
  })
  expect(await callRowsOf(ctx, 'tool-called')).toHaveLength(1)
  expect(await callRowsOf(ctx, 'tool-dispatched')).toHaveLength(1)
  expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(1)
  expect(await saidCountOf(ctx, HOST_A_TEXT)).toBe(0)
  expect(modelCalls(ctx)).toBe(2)
  await expectNoFailure(ctx)
  expect((await wakesOf(ctx)).map((wake) => wake.state)).toEqual([
    ESandboxWakeState.Interrupted,
    ESandboxWakeState.Ready,
  ])
  const { lease } = await ctx.rig.plane.currentLease({ sessionId: ctx.sessionId })
  expectEpochsOrdered({ events: await ctx.record(), finalEpoch: lease.epoch })
}

describeHandoff({
  name: 'a turn that starts while the sandbox wakes waits through the wake, shows no failure and runs once',
  prompt: 'run it once the pod is up',
  prepared: true,
  knobs: KNOBS,

  takeOverScripts({ sessionId }) {
    return { [sessionId]: [{ text: HOST_B_TEXT }] }
  },

  async start(ctx): Promise<HostProcess> {
    writeFileSync(REQUESTS, '')
    ctx.path(WAKE_GATE)
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: { [ctx.sessionId]: scriptOf({ ctx, finished: HOST_A_TEXT }) },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitForWakeStates({
      ctx,
      what: 'host A to announce the wake it is waiting on',
      states: [ESandboxWakeState.Waking],
    })
    await expectWorkHeldByTheWake(ctx)
    return hostA
  },

  async inFlight(ctx) {
    await waitForRestartedWake(ctx)
    await expectWorkHeldByTheNewWake(ctx)
  },

  async release(ctx) {
    releaseWake({ ctx })
  },

  settled: expectRanOnce,

  async runs(ctx) {
    return ctx.runCount('runs')
  },

  async interrupted(ctx) {
    await waitForRestartedWake(ctx)
    await expectWorkHeldThroughALongWake(ctx)
    releaseWake({ ctx })
    await expectRanOnce(ctx)
  },
})
