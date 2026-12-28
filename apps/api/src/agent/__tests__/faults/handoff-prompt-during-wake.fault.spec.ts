import { writeFileSync } from 'node:fs'

import { EMessageOrigin, ESandboxWakeState, ETurnOutcome } from '@dltech/atlas-core'
import { INBOX_KIND_MESSAGE } from '@dltech/atlas-protocol'
import { expect } from 'bun:test'

import type { HostProcess } from '../../testing/fault-rig'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import { callIdOf, isDoneResult } from './fault-support'
import {
  ofType,
  recordOf,
  releaseWake,
  requestsFileOf,
  waitForModelRequests,
  waitForWakeStates,
  wakeKnobsOf,
  WAKE_GATE,
} from './sandbox-wake-support'

const CALL_ID = 'c1'
const REQUESTS = requestsFileOf('prompt-during-wake')
const KNOBS = wakeKnobsOf(REQUESTS)
const FIRST_ANSWER = 'answered before the pod was up'
const SECOND_PROMPT = 'now run it in the pod'
const HOST_A_TEXT = 'host a finished'
const HOST_B_TEXT = 'host b finished'

const callRowsOf = async (ctx: HandoffContext, type: string) =>
  (await ctx.record()).filter((row) => row.type === type && callIdOf(row) === CALL_ID)

const saidCountOf = async (args: {
  ctx: HandoffContext
  type: 'assistant-said' | 'user-said'
  text: string
}): Promise<number> =>
  ofType(await recordOf(args.ctx), args.type).filter((event) =>
    JSON.stringify(event).includes(args.text),
  ).length

const waitForRestartedWake = (ctx: HandoffContext): Promise<void> =>
  waitForWakeStates({
    ctx,
    what: 'the new holder to record its own wake',
    states: [ESandboxWakeState.Interrupted, ESandboxWakeState.Waking],
    timeoutMs: 60_000,
  })

const expectRanOnce = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the bash call of the second prompt to end and host B to answer',
    check: async () =>
      (await callRowsOf(ctx, 'tool-result')).filter(isDoneResult).length === 1 &&
      (await saidCountOf({ ctx, type: 'assistant-said', text: HOST_B_TEXT })) === 1,
    timeoutMs: 60_000,
  })
  expect(await callRowsOf(ctx, 'tool-called')).toHaveLength(1)
  expect(await callRowsOf(ctx, 'tool-dispatched')).toHaveLength(1)
  expect(await saidCountOf({ ctx, type: 'user-said', text: SECOND_PROMPT })).toBe(1)
  expect(await saidCountOf({ ctx, type: 'assistant-said', text: FIRST_ANSWER })).toBe(1)
  expect(await saidCountOf({ ctx, type: 'assistant-said', text: HOST_A_TEXT })).toBe(0)
  const failed = ofType(await recordOf(ctx), 'turn-ended').filter(
    (event) => event.outcome === ETurnOutcome.Failed,
  )
  expect(failed).toEqual([])
}

describeHandoff({
  name: 'a prompt posted after the answer runs once when the sandbox wake crosses a handoff',
  prompt: 'answer without the pod',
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
      scripts: {
        [ctx.sessionId]: [
          { text: FIRST_ANSWER },
          {
            calls: [
              {
                callId: CALL_ID,
                name: 'bash',
                input: {
                  description: 'needs the pod',
                  command: `echo run >> ${ctx.path('runs')}; echo done`,
                },
              },
            ],
          },
          { text: HOST_A_TEXT },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'host A to answer the first prompt while the pod wakes',
      check: async () =>
        (await saidCountOf({ ctx, type: 'assistant-said', text: FIRST_ANSWER })) === 1,
      timeoutMs: 30_000,
    })
    await waitForWakeStates({
      ctx,
      what: 'host A to announce the wake it is waiting on',
      states: [ESandboxWakeState.Waking],
    })
    await ctx.rig.plane.post({
      sessionId: ctx.sessionId,
      kind: INBOX_KIND_MESSAGE,
      payload: JSON.stringify({ text: SECOND_PROMPT, via: EMessageOrigin.Operator }),
    })
    await ctx.rig.wake(ctx.sessionId)
    await waitForModelRequests({
      file: REQUESTS,
      sessionId: ctx.sessionId,
      count: 2,
      what: 'the second prompt to reach the model before the wake ends',
    })
    await waitUntil({
      what: 'the bash call of the second prompt to wait on the pod',
      check: async () => (await callRowsOf(ctx, 'tool-called')).length === 1,
      timeoutMs: 30_000,
    })
    expect(ofType(await recordOf(ctx), 'sandbox-wake-ended')).toHaveLength(0)
    return hostA
  },

  async inFlight(ctx) {
    await waitForRestartedWake(ctx)
    expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(0)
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
    releaseWake({ ctx })
    await expectRanOnce(ctx)
  },
})
