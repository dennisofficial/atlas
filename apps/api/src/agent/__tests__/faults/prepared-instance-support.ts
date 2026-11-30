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
  (await ctx.events()).filter((row) => row.type === type && callIdOf(row) === CALL_ID)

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
    scripts: { [ctx.sessionId]: scriptOf({ ctx, finished: 'host a finished' }) },
    setupScript: SETUP_SCRIPT,
  })
  await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
  await waitForWakeStates({
    ctx,
    what: 'host A to announce the wake it is waiting on',
    states: [ESandboxWakeState.Waking],
  })
  expect(modelRequestsOf({ file: args.requestsFile, sessionId: ctx.sessionId })).toBe(0)
  return hostA
}

export const releaseGate = (ctx: HandoffContext): void => releaseWake({ ctx })

export const recordedEventsOf = async (ctx: HandoffContext): Promise<RecordEvent[]> => recordOf(ctx)

export const preparedInstancesOf = async (ctx: HandoffContext): Promise<(string | undefined)[]> =>
  (await recordedEventsOf(ctx))
    .filter((event) => event.type === 'workspace-prepared')
    .map((event) => (event as { instanceId?: string }).instanceId)
