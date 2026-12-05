import { writeFileSync } from 'node:fs'

import { ESandboxWakeOutcome, ESandboxWakeState, ETurnOutcome } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import type { HostProcess } from '../../testing/fault-rig'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import { callIdOf, isDoneResult } from './fault-support'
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
const REQUESTS = requestsFileOf('long-wake')
const KNOBS = wakeKnobsOf(REQUESTS)
const HOST_A_TEXT = 'host a finished'
const HOST_B_TEXT = 'host b finished'
const PENDING_HOLD_MS = 6_000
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

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

const expectNoWakeFailureAndNoFailedTurn = async (ctx: HandoffContext): Promise<void> => {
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

const expectAtMostOneOpenWake = async (ctx: HandoffContext): Promise<void> => {
  const open = (await wakesOf(ctx)).filter((wake) => wake.state === ESandboxWakeState.Waking)
  expect(open.length).toBeLessThanOrEqual(1)
}

const expectWorkStillHeld = async (ctx: HandoffContext): Promise<void> => {
  expect(await callRowsOf(ctx, 'tool-dispatched')).toHaveLength(0)
  expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(0)
  expect((await wakesOf(ctx)).at(-1)?.state).toBe(ESandboxWakeState.Waking)
  await expectNoWakeFailureAndNoFailedTurn(ctx)
  await expectAtMostOneOpenWake(ctx)
}

const holdWakePending = async (ctx: HandoffContext): Promise<void> => {
  const until = Date.now() + PENDING_HOLD_MS
  while (Date.now() < until) {
    await expectWorkStillHeld(ctx)
    await sleep(PENDING_CHECK_MS)
  }
  await expectWorkStillHeld(ctx)
}

const waitForRestartedWake = async (ctx: HandoffContext): Promise<void> =>
  waitForWakeStates({
    ctx,
    what: 'the new holder to record its own wake after the earlier one folds as interrupted',
    states: [ESandboxWakeState.Interrupted, ESandboxWakeState.Waking],
    timeoutMs: 60_000,
  })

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
  expect(await saidCountOf(ctx, HOST_B_TEXT)).toBe(1)
  expect(modelCalls(ctx)).toBe(2)
  await expectNoWakeFailureAndNoFailedTurn(ctx)
  const wakes = await wakesOf(ctx)
  expect(wakes.at(-1)?.state).toBe(ESandboxWakeState.Ready)
  expect(wakes.filter((wake) => wake.state === ESandboxWakeState.Ready)).toHaveLength(1)
  expect(wakes.filter((wake) => wake.state === ESandboxWakeState.Waking)).toHaveLength(0)
}

describeHandoff({
  name: 'a turn waits through a pending wake across a handoff, shows no failure, and runs once when the pod comes up',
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
    expect(await callRowsOf(ctx, 'tool-called')).toHaveLength(1)
    await holdWakePending(ctx)
    return hostA
  },

  async inFlight(ctx) {
    await waitForRestartedWake(ctx)
    await holdWakePending(ctx)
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
    await holdWakePending(ctx)
    releaseWake({ ctx })
    await expectRanOnce(ctx)
  },
})
