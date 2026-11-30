import { expect } from 'bun:test'

import { describeHandoff, type HandoffContext } from '../../testing/handoff-suite'
import type { HostProcess } from '../../testing/fault-rig'
import {
  callRowsOf,
  preparedInstancesOf,
  recordedEventsOf,
  releaseGate,
  requestsOf,
  scriptOf,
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

  takeOverScripts({ sessionId, ctx }) {
    return { [sessionId]: scriptOf({ ctx, finished: 'host b finished' }) }
  },

  async start(ctx): Promise<HostProcess> {
    return startHostAWaking({ ctx, requestsFile: REQUESTS, knobs: KNOBS, instanceId: INSTANCE })
  },

  async inFlight(ctx) {
    await waitForRestartedWake(ctx)
    await expectNoSetup(ctx)
  },

  async release(ctx) {
    releaseGate(ctx)
  },

  async settled(ctx) {
    await waitForOneDoneResult(ctx)
    expect(await callRowsOf(ctx, 'tool-called')).toHaveLength(1)
    expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(1)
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
