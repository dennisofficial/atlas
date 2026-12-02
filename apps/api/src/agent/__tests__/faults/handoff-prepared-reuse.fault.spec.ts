import { expect } from 'bun:test'

import { describeHandoff, type HandoffContext } from '../../testing/handoff-suite'
import type { HostProcess } from '../../testing/fault-rig'
import {
  expectOneDispatch,
  expectWorkStillHeld,
  HOST_B_TEXT,
  preparedInstancesOf,
  recordedEventsOf,
  releaseGate,
  requestsOf,
  SETUP_RUNS,
  startHostAWaking,
  waitForOneDoneResult,
  waitForRestartedWake,
} from './prepared-instance-support'

const INSTANCE = 'inst-1'
const { file: REQUESTS, knobs: KNOBS } = requestsOf('prepared-reuse')

const expectNoSetup = async (ctx: HandoffContext): Promise<void> => {
  const types = (await recordedEventsOf(ctx)).map((event) => event.type)
  expect(types).not.toContain('workspace-step')
  expect(types).not.toContain('workspace-attempt-started')
  expect(ctx.runCount(SETUP_RUNS)).toBe(0)
}

describeHandoff({
  name: 'a prepared session taken over on the instance it was prepared on',
  prompt: 'run it',
  prepared: true,
  preparedInstanceId: INSTANCE,
  setupScript: 'echo run >> setup-runs; echo ready',
  knobs: KNOBS,

  takeOverScripts({ sessionId }) {
    return { [sessionId]: [{ text: HOST_B_TEXT }] }
  },

  async start(ctx): Promise<HostProcess> {
    return startHostAWaking({ ctx, requestsFile: REQUESTS, knobs: KNOBS, instanceId: INSTANCE })
  },

  async inFlight(ctx) {
    await waitForRestartedWake(ctx)
    await expectWorkStillHeld(ctx)
    await expectNoSetup(ctx)
  },

  async release(ctx) {
    releaseGate(ctx)
  },

  async settled(ctx) {
    await waitForOneDoneResult(ctx)
    await expectOneDispatch(ctx)
    await expectNoSetup(ctx)
    expect(await preparedInstancesOf(ctx)).toEqual([INSTANCE])
  },

  async runs(ctx) {
    return ctx.runCount('runs')
  },

  async interrupted(ctx) {
    await waitForRestartedWake(ctx)
    releaseGate(ctx)
    await waitForOneDoneResult(ctx)
    await expectNoSetup(ctx)
  },
})
