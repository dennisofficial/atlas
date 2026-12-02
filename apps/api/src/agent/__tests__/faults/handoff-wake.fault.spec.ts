import { writeFileSync } from 'node:fs'

import { ESandboxWakeState } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import type { HostProcess } from '../../testing/fault-rig'
import { callIdOf, isDoneResult } from './fault-support'
import {
  modelRequestsOf,
  releaseWake,
  requestsFileOf,
  wakeKnobsOf,
  wakesOf,
  waitForWakeStates,
} from './sandbox-wake-support'

const CALL_ID = 'c1'
const REQUESTS = requestsFileOf('wake-call')
const KNOBS = wakeKnobsOf(REQUESTS)
const HOST_A_TEXT = 'host a finished'
const HOST_B_TEXT = 'host b finished'

const scriptOf = (args: { ctx: HandoffContext; finished: string }) => [
  {
    calls: [
      {
        callId: CALL_ID,
        name: 'bash',
        input: {
          description: 'quick',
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

const saidRowsOf = async (ctx: HandoffContext, text: string) =>
  (await ctx.record()).filter(
    (row) => row.type === 'assistant-said' && JSON.stringify(row).includes(text),
  )

const expectTurnRunsWhileTheWakeHolds = async (ctx: HandoffContext): Promise<void> => {
  expect(modelCalls(ctx)).toBeGreaterThan(0)
  expect(await callRowsOf(ctx, 'tool-called')).toHaveLength(1)
  expect(await callRowsOf(ctx, 'tool-dispatched')).toHaveLength(0)
  expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(0)
}

const expectWorkStillHeld = async (ctx: HandoffContext): Promise<void> => {
  expect(await callRowsOf(ctx, 'tool-dispatched')).toHaveLength(0)
  expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(0)
}

const wantCount = (args: { what: string; got: number; want: number }): void => {
  if (args.got !== args.want) {
    throw new Error(`${args.what}: the record held ${args.got}, wanted ${args.want}`)
  }
}

const expectOneAnswer = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the bash call to report its end and host B to answer',
    check: async () =>
      (await callRowsOf(ctx, 'tool-result')).filter(isDoneResult).length === 1 &&
      (await saidRowsOf(ctx, HOST_B_TEXT)).length === 1,
    timeoutMs: 60_000,
  })
  wantCount({
    what: 'tool results',
    got: (await callRowsOf(ctx, 'tool-result')).length,
    want: 1,
  })
  wantCount({
    what: 'tool dispatches',
    got: (await callRowsOf(ctx, 'tool-dispatched')).length,
    want: 1,
  })
  wantCount({
    what: 'answers from host A',
    got: (await saidRowsOf(ctx, HOST_A_TEXT)).length,
    want: 0,
  })
  wantCount({
    what: 'answers from host B',
    got: (await saidRowsOf(ctx, HOST_B_TEXT)).length,
    want: 1,
  })
  expect((await wakesOf(ctx)).at(-1)?.state).toBe(ESandboxWakeState.Ready)
}

const waitForRestartedWake = async (ctx: HandoffContext): Promise<void> =>
  waitForWakeStates({
    ctx,
    what: 'the new holder to record its own wake after the earlier one folds as interrupted',
    states: [ESandboxWakeState.Interrupted, ESandboxWakeState.Waking],
    timeoutMs: 60_000,
  })

describeHandoff({
  name: 'a turn that starts while the sandbox wakes records the wake',
  prompt: 'run it',
  prepared: true,
  knobs: KNOBS,

  takeOverScripts({ sessionId }) {
    return { [sessionId]: [{ text: HOST_B_TEXT }] }
  },

  async start(ctx): Promise<HostProcess> {
    writeFileSync(REQUESTS, '')
    ctx.path('wake-gate')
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
    await expectTurnRunsWhileTheWakeHolds(ctx)
    return hostA
  },

  async inFlight(ctx) {
    await waitForRestartedWake(ctx)
    await expectWorkStillHeld(ctx)
  },

  async release(ctx) {
    releaseWake({ ctx })
  },

  settled: expectOneAnswer,

  async runs(ctx) {
    return ctx.runCount('runs')
  },

  async interrupted(ctx) {
    await waitForRestartedWake(ctx)
    await expectWorkStillHeld(ctx)
    releaseWake({ ctx })
    await expectOneAnswer(ctx)
  },
})
