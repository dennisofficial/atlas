import { writeFileSync } from 'node:fs'

import { ESandboxWakeState } from '@dltech/atlas-core'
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
  wakesOf,
  waitForWakeStates,
} from './sandbox-wake-support'

const REQUESTS = requestsFileOf('wake-no-turn')
const KNOBS = wakeKnobsOf(REQUESTS)

const rowCountOf = async (ctx: HandoffContext, type: string): Promise<number> =>
  (await recordOf(ctx)).filter((row) => row.type === type).length

const expectNoTurn = async (ctx: HandoffContext): Promise<void> => {
  expect(await rowCountOf(ctx, 'turn-started')).toBe(0)
  expect(await rowCountOf(ctx, 'turn-ended')).toBe(0)
  expect(modelRequestsOf({ file: REQUESTS, sessionId: ctx.sessionId })).toBe(0)
}

const waitForReady = (ctx: HandoffContext): Promise<void> =>
  waitUntil({
    what: 'the takeover to record the wake ready',
    check: async () => (await wakesOf(ctx)).at(-1)?.state === ESandboxWakeState.Ready,
    timeoutMs: 60_000,
  })

const waitForRestartedWake = async (ctx: HandoffContext): Promise<void> => {
  try {
    await waitForWakeStates({
      ctx,
      what: 'the new holder to record its own wake after the earlier one folds as interrupted',
      states: [ESandboxWakeState.Interrupted, ESandboxWakeState.Waking],
      timeoutMs: 60_000,
    })
  } catch (error: unknown) {
    const seen = (await wakesOf(ctx)).map((wake) => `${wake.state}:${wake.reason ?? 'no reason'}`)
    throw new Error(
      `${error instanceof Error ? error.message : String(error)} (wakes: ${seen.join(', ') || 'none'})`,
    )
  }
  await expectNoTurn(ctx)
}

const expectOneWakeRow = async (ctx: HandoffContext): Promise<void> => {
  await waitForReady(ctx)
  const wakes = await wakesOf(ctx)
  expect(wakes.filter((wake) => wake.state === ESandboxWakeState.Ready)).toHaveLength(1)
  expect(await rowCountOf(ctx, 'sandbox-wake-ended')).toBe(1)
  await expectNoTurn(ctx)
}

describeHandoff({
  name: 'a wake with no turn records its row once, whichever host takes it over',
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
    await waitForWakeStates({
      ctx,
      what: 'host A to announce the wake it is waiting on',
      states: [ESandboxWakeState.Waking],
    })
    await expectNoTurn(ctx)
    return hostA
  },

  async inFlight(ctx) {
    await waitForRestartedWake(ctx)
  },

  async release(ctx) {
    releaseWake({ ctx })
  },

  settled: expectOneWakeRow,

  async runs(ctx) {
    return (await wakesOf(ctx)).filter((wake) => wake.state === ESandboxWakeState.Ready).length
  },

  async interrupted(ctx) {
    await waitForRestartedWake(ctx)
    releaseWake({ ctx })
    await expectOneWakeRow(ctx)
  },
})
