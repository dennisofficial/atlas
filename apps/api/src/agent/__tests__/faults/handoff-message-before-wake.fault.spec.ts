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
  waitForWakeStates,
} from './sandbox-wake-support'

const REQUESTS = requestsFileOf('message-before-wake')
const KNOBS = wakeKnobsOf(REQUESTS)
const PROMPT = 'say it before the sandbox is up'
const REPLY = 'answered once after the wake'

const modelCalls = (ctx: HandoffContext): number =>
  modelRequestsOf({ file: REQUESTS, sessionId: ctx.sessionId })

const expectMessageRecordedOnce = async (ctx: HandoffContext): Promise<void> => {
  const events = await recordOf(ctx)
  const said = ofType(events, 'user-said').filter((event) => event.text === PROMPT)
  expect(said).toHaveLength(1)
  expect(ofType(events, 'input-posted')).toHaveLength(1)
  expect(ofType(events, 'turn-started')).toHaveLength(1)
  const order = (type: string): number => events.findIndex((event) => event.type === type)
  expect(order('turn-started')).toBeLessThan(order('input-posted'))
  expect(order('input-posted')).toBeLessThan(order('user-said'))
}

const expectSaidBeforeAnyModelCall = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the message to be said while the sandbox still wakes',
    check: async () => ofType(await recordOf(ctx), 'user-said').length >= 1,
    timeoutMs: 60_000,
  })
  expect(modelCalls(ctx)).toBe(0)
  expect(ofType(await recordOf(ctx), 'turn-ended')).toHaveLength(0)
  await expectMessageRecordedOnce(ctx)
}

const expectOneAnswer = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the turn to end',
    check: async () => ofType(await recordOf(ctx), 'turn-ended').length >= 1,
    timeoutMs: 60_000,
  })
  const events = await recordOf(ctx)
  expect(ofType(events, 'turn-ended')).toHaveLength(1)
  expect(ofType(events, 'turn-ended')[0]).toMatchObject({ outcome: ETurnOutcome.Completed })
  expect(
    ofType(events, 'assistant-said').filter((event) => JSON.stringify(event).includes(REPLY)),
  ).toHaveLength(1)
  await expectMessageRecordedOnce(ctx)
}

describeHandoff({
  name: 'a message is recorded before the sandbox wake and answered once after it',
  prompt: PROMPT,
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
    await expectSaidBeforeAnyModelCall(ctx)
    return hostA
  },

  async inFlight(ctx) {
    await waitForWakeStates({
      ctx,
      what: 'host B to record its own wake after the earlier one folds as interrupted',
      states: [ESandboxWakeState.Interrupted, ESandboxWakeState.Waking],
      timeoutMs: 60_000,
    })
    await expectSaidBeforeAnyModelCall(ctx)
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
    await expectSaidBeforeAnyModelCall(ctx)
    releaseWake({ ctx })
    await expectOneAnswer(ctx)
  },
})
