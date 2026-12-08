import { writeFileSync } from 'node:fs'
import { expect } from 'bun:test'
import { runPodReplace } from '@dltech/atlas-pods'

import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import type { HostProcess } from '../../testing/fault-rig'
import {
  expectOneDispatch,
  HOST_B_TEXT,
  INSTANCE_FILE,
  preparedInstancesOf,
  releaseGate,
  requestsOf,
  SETUP_RUNS,
  startHostAWaking,
  waitForOneDoneResult,
  waitForRestartedWake,
} from './prepared-instance-support'

const OLD_INSTANCE = 'inst-a'
const NEW_INSTANCE = 'inst-b'
const { file: REQUESTS, knobs: KNOBS } = requestsOf('pod-replaced')

const replacePod = async (ctx: HandoffContext): Promise<string[]> => {
  const retired: string[] = []
  await runPodReplace({
    podSessionId: ctx.sessionId,
    instanceId: OLD_INSTANCE,
    deps: {
      retire: async ({ instanceId }) => {
        retired.push(instanceId)
      },
      unlink: async () => {
        writeFileSync(ctx.path(INSTANCE_FILE), NEW_INSTANCE)
        return true
      },
      placed: async () => [],
      lease: async ({ sessionId }) => {
        const current = await ctx.rig.plane.currentLease({ sessionId })
        return { epoch: current.lease.epoch }
      },
      wake: async ({ sessionId, epoch }) => {
        const revoked = await ctx.rig.plane.revoke({ sessionId, wantsHolder: true, epoch })
        return { revoked: !('ok' in revoked && !revoked.ok) }
      },
    },
  })
  return retired
}

describeHandoff({
  name: 'a prepared session whose waking pod is replaced',
  prompt: 'run it',
  prepared: true,
  preparedInstanceId: OLD_INSTANCE,
  setupScript: 'echo run >> setup-runs; echo ready',
  knobs: KNOBS,
  podRestart: 'survives',

  takeOverScripts({ sessionId }) {
    return { [sessionId]: [{ text: HOST_B_TEXT }] }
  },

  async start(ctx): Promise<HostProcess> {
    const hostA = await startHostAWaking({
      ctx,
      requestsFile: REQUESTS,
      knobs: KNOBS,
      instanceId: OLD_INSTANCE,
    })
    expect(await replacePod(ctx)).toEqual([OLD_INSTANCE])
    return hostA
  },

  async inFlight(ctx) {
    await waitForRestartedWake(ctx)
    expect(ctx.runCount(SETUP_RUNS)).toBe(0)
  },

  async release(ctx) {
    releaseGate(ctx)
  },

  async settled(ctx) {
    await waitForOneDoneResult(ctx)
    await expectOneDispatch(ctx)
    await waitUntil({
      what: 'the replacement instance to be recorded as prepared',
      check: async () => (await preparedInstancesOf(ctx)).at(-1) === NEW_INSTANCE,
      timeoutMs: 30_000,
    })
    expect(await preparedInstancesOf(ctx)).toEqual([OLD_INSTANCE, NEW_INSTANCE])
  },

  async runs(ctx) {
    return ctx.runCount(SETUP_RUNS)
  },
})
