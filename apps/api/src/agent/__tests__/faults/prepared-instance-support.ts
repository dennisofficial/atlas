import { writeFileSync } from 'node:fs'

import { ESandboxWakeState, type RecordEvent } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import { waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import { callIdOf, isDoneResult } from './fault-support'
import {
  modelRequestsOf,
  recordOf,
  releaseWake,
  requestsFileOf,
  wakeKnobsOf,
  waitForWakeStates,
} from './sandbox-wake-support'

export const CALL_ID = 'c1'
export const INSTANCE_FILE = 'instance-id'
export const SETUP_SCRIPT = 'echo run >> setup-runs; echo ready'
export const SETUP_RUNS = 'setup-runs'
export const HOST_A_TEXT = 'host a finished'
export const HOST_B_TEXT = 'host b finished'

export const requestsOf = (name: string) => {
  const file = requestsFileOf(name)
  const knobs: HostKnobs = { ...wakeKnobsOf(file), instanceIdFile: INSTANCE_FILE }
  return { file, knobs }
}

export const scriptOf = (args: { ctx: HandoffContext; finished: string }) => [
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

export const callRowsOf = async (ctx: HandoffContext, type: string) =>
  (await ctx.record()).filter((row) => row.type === type && callIdOf(row) === CALL_ID)

export const expectTurnRunsWhileTheWakeHolds = async (args: {
  ctx: HandoffContext
  requestsFile: string
}): Promise<void> => {
  expect(
    modelRequestsOf({ file: args.requestsFile, sessionId: args.ctx.sessionId }),
  ).toBeGreaterThan(0)
  expect(await callRowsOf(args.ctx, 'tool-called')).toHaveLength(1)
  expect(await callRowsOf(args.ctx, 'tool-dispatched')).toHaveLength(0)
  expect(await callRowsOf(args.ctx, 'tool-result')).toHaveLength(0)
}

export const expectWorkStillHeld = async (ctx: HandoffContext): Promise<void> => {
  expect(await callRowsOf(ctx, 'tool-dispatched')).toHaveLength(0)
  expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(0)
}

export const expectOneDispatch = async (ctx: HandoffContext): Promise<void> => {
  expect(await callRowsOf(ctx, 'tool-called')).toHaveLength(1)
  expect(await callRowsOf(ctx, 'tool-dispatched')).toHaveLength(1)
  expect(await callRowsOf(ctx, 'tool-result')).toHaveLength(1)
}

export const waitForOneDoneResult = async (ctx: HandoffContext): Promise<void> =>
  waitUntil({
    what: 'the bash call to report its end',
    check: async () => (await callRowsOf(ctx, 'tool-result')).filter(isDoneResult).length === 1,
    timeoutMs: 60_000,
  })

export const waitForRestartedWake = async (ctx: HandoffContext): Promise<void> =>
  waitForWakeStates({
    ctx,
    what: 'the new holder to record its own wake after the earlier one folds as interrupted',
    states: [ESandboxWakeState.Interrupted, ESandboxWakeState.Waking],
    timeoutMs: 60_000,
  })

export const startHostAWaking = async (args: {
  ctx: HandoffContext
  requestsFile: string
  knobs: HostKnobs
  instanceId: string
}): Promise<HostProcess> => {
  const { ctx } = args
  writeFileSync(args.requestsFile, '')
  ctx.path('wake-gate')
  writeFileSync(ctx.path(INSTANCE_FILE), args.instanceId)
  ctx.path(SETUP_RUNS)
  const hostA = await ctx.rig.spawnHost({
    label: 'host-a',
    daemonUrl: ctx.daemon.url,
    workspace: ctx.workspace,
    knobs: args.knobs,
    scripts: { [ctx.sessionId]: scriptOf({ ctx, finished: HOST_A_TEXT }) },
    setupScript: SETUP_SCRIPT,
  })
  await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
  await waitForWakeStates({
    ctx,
    what: 'host A to announce the wake it is waiting on',
    states: [ESandboxWakeState.Waking],
  })
  await expectTurnRunsWhileTheWakeHolds({ ctx, requestsFile: args.requestsFile })
  return hostA
}

export const releaseGate = (ctx: HandoffContext): void => releaseWake({ ctx })

export const recordedEventsOf = async (ctx: HandoffContext): Promise<RecordEvent[]> => recordOf(ctx)

export const preparedInstancesOf = async (ctx: HandoffContext): Promise<(string | undefined)[]> =>
  (await recordedEventsOf(ctx))
    .filter((event) => event.type === 'workspace-prepared')
    .map((event) => (event as { instanceId?: string }).instanceId)
