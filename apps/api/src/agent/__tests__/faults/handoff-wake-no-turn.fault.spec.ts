import { writeFileSync } from 'node:fs'

import { expect } from 'bun:test'

import type { HostProcess } from '../../testing/fault-rig'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import {
  modelRequestsOf,
  recordOf,
  requestsFileOf,
  releaseWake,
  wakeKnobsOf,
  WAKE_GATE,
} from './sandbox-wake-support'

const REQUESTS = requestsFileOf('wake-no-turn')
const KNOBS = wakeKnobsOf(REQUESTS)

const rowCountOf = async (ctx: HandoffContext, type: string): Promise<number> =>
  (await recordOf(ctx)).filter((row) => row.type === type).length

const expectNoTurnAndNoWakeRow = async (ctx: HandoffContext): Promise<void> => {
  expect(await rowCountOf(ctx, 'turn-started')).toBe(0)
  expect(await rowCountOf(ctx, 'turn-ended')).toBe(0)
  expect(modelRequestsOf({ file: REQUESTS, sessionId: ctx.sessionId })).toBe(0)
  expect(await rowCountOf(ctx, 'sandbox-wake-started')).toBe(0)
  expect(await rowCountOf(ctx, 'sandbox-wake-ended')).toBe(0)
}

const expectOneBoot = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the takeover to record the workspace prepared',
    check: async () => (await rowCountOf(ctx, 'workspace-prepared')) === 1,
    timeoutMs: 60_000,
  })
  await expectNoTurnAndNoWakeRow(ctx)
}

describeHandoff({
  name: 'a first boot with no turn records no wake row, whichever host takes it over',
  prompt: null,
  prepared: false,
  knobs: KNOBS,

  takeOverScripts() {
    return {}
  },

  async start(ctx): Promise<HostProcess> {
    writeFileSync(REQUESTS, '')
    ctx.path(WAKE_GATE)
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {},
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'host A to start the first boot it is waiting on',
      check: async () => (await rowCountOf(ctx, 'workspace-attempt-started')) > 0,
      timeoutMs: 30_000,
    })
    await expectNoTurnAndNoWakeRow(ctx)
    return hostA
  },

  async inFlight(ctx) {
    expect(await rowCountOf(ctx, 'workspace-prepared')).toBe(0)
    await expectNoTurnAndNoWakeRow(ctx)
  },

  async release(ctx) {
    releaseWake({ ctx })
  },

  settled: expectOneBoot,

  async runs(ctx) {
    return rowCountOf(ctx, 'workspace-prepared')
  },

  async interrupted(ctx) {
    releaseWake({ ctx })
    await expectOneBoot(ctx)
  },
})
