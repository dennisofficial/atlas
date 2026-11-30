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
  (await ctx.events()).filter((row) => row.type === type && callIdOf(row) === CALL_ID)

const expectNoCallYet = async (ctx: HandoffContext): Promise<void> => {
  expect(modelCalls(ctx)).toBe(0)
  expect(await callRowsOf(ctx, 'tool-called')).toHaveLength(0)
  expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(0)
}

const waitForRestartedWake = async (ctx: HandoffContext): Promise<void> =>
  waitForWakeStates({
    ctx,
    what: 'the new holder to record its own wake after the earlier one folds as interrupted',
    states: [ESandboxWakeState.Interrupted, ESandboxWakeState.Waking],
    timeoutMs: 60_000,
  })

const waitForOneDoneResult = async (ctx: HandoffContext): Promise<void> =>
  waitUntil({
    what: 'the bash call to report its end',
    check: async () => (await callRowsOf(ctx, 'tool-result')).filter(isDoneResult).length === 1,
    timeoutMs: 60_000,
  })

describeHandoff({
  name: 'a message that starts the turn while the pod is still waking',
  prompt: 'run it',
  prepared: true,
  knobs: KNOBS,

  takeOverScripts({ sessionId, ctx }) {
    return { [sessionId]: scriptOf({ ctx, finished: 'host b finished' }) }
  },

  async start(ctx): Promise<HostProcess> {
    writeFileSync(REQUESTS, '')
    ctx.path('wake-gate')
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: { [ctx.sessionId]: scriptOf({ ctx, finished: 'host a finished' }) },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitForWakeStates({
      ctx,
      what: 'host A to announce the wake it is waiting on',
      states: [ESandboxWakeState.Waking],
    })
    await expectNoCallYet(ctx)
    expect(ctx.daemon.proxy.connections()).toBe(0)
    return hostA
  },

  async inFlight(ctx) {
    await waitForRestartedWake(ctx)
    await expectNoCallYet(ctx)
  },

  async release(ctx) {
    releaseWake({ ctx })
  },

  async settled(ctx) {
    await waitForOneDoneResult(ctx)
    expect(await callRowsOf(ctx, 'tool-called')).toHaveLength(1)
    expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(1)
    expect(await callRowsOf(ctx, 'tool-dispatched')).toHaveLength(1)
    expect((await wakesOf(ctx)).at(-1)?.state).toBe(ESandboxWakeState.Ready)
  },

  async runs(ctx) {
    return ctx.runCount('runs')
  },

  async interrupted(ctx) {
    await waitForRestartedWake(ctx)
    await expectNoCallYet(ctx)
    releaseWake({ ctx })
    await waitForOneDoneResult(ctx)
    expect(await callRowsOf(ctx, 'tool-called')).toHaveLength(1)
    expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(1)
  },
})
