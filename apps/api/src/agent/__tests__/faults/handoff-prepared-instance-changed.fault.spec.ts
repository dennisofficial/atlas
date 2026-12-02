import { expect } from 'bun:test'

import { describeHandoff } from '../../testing/handoff-suite'
import type { HostProcess } from '../../testing/fault-rig'
import {
  expectOneDispatch,
  expectWorkStillHeld,
  HOST_B_TEXT,
  preparedInstancesOf,
  releaseGate,
  requestsOf,
  SETUP_RUNS,
  startHostAWaking,
  waitForOneDoneResult,
  waitForRestartedWake,
} from './prepared-instance-support'
import { waitUntil } from '../../testing/handoff-suite'

const OLD_INSTANCE = 'inst-old'
const NEW_INSTANCE = 'inst-new'
const { file: REQUESTS, knobs: KNOBS } = requestsOf('prepared-instance-changed')

describeHandoff({
  name: 'a prepared session whose sandbox instance changed',
  prompt: 'run it',
  prepared: true,
  preparedInstanceId: OLD_INSTANCE,
  setupScript: 'echo run >> setup-runs; echo ready',
  knobs: KNOBS,

  takeOverScripts({ sessionId }) {
    return { [sessionId]: [{ text: HOST_B_TEXT }] }
  },

  async start(ctx): Promise<HostProcess> {
    return startHostAWaking({ ctx, requestsFile: REQUESTS, knobs: KNOBS, instanceId: NEW_INSTANCE })
  },

  async inFlight(ctx) {
    await waitForRestartedWake(ctx)
    await expectWorkStillHeld(ctx)
    expect(ctx.runCount(SETUP_RUNS)).toBe(0)
  },

  async release(ctx) {
    releaseGate(ctx)
  },

  async settled(ctx) {
    await waitForOneDoneResult(ctx)
    await expectOneDispatch(ctx)
    await waitUntil({
      what: 'the new instance to be recorded as prepared',
      check: async () => (await preparedInstancesOf(ctx)).at(-1) === NEW_INSTANCE,
      timeoutMs: 30_000,
    })
    expect(await preparedInstancesOf(ctx)).toEqual([OLD_INSTANCE, NEW_INSTANCE])
  },

  async runs(ctx) {
    return ctx.runCount(SETUP_RUNS)
  },
})
