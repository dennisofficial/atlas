import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { RecordEvent } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import {
  describeHandoff,
  UNSETTLED_DRAIN_ABORT_CAP_MS,
  waitUntil,
  type HandoffContext,
} from '../../testing/handoff-suite'
import {
  FORCED_AT_TOKENS,
  FRESH_USAGE,
  ofType,
  PAST_THRESHOLD_USAGE,
  ROTATE_NEEDLE,
  rotatedOf,
  rotationRequestsOf,
  rowsOf,
  saidOf,
  teammateRotationOf,
  WINDOW,
} from './forced-rotate-support'

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const REQUESTS = join(tmpdir(), `atlas-forced-rotate-crew-requests-${RUN}.jsonl`)
const PROMPT = `FORCED-CREW-${RUN} start one sub-agent and answer`
const BRIEF = `FORCED-CREW-BRIEF-${RUN} report to the parent`
const CHILD_REPORT = `FORCED-CREW-REPORT-${RUN} the sub-agent finished`
const PARENT_TEXT = `FORCED-CREW-PARENT-${RUN} waiting for the sub-agent`
const PARENT_AFTER = `FORCED-CREW-AFTER-${RUN} read the report in the fresh context`
const HANDOFF_BRIEF = `FORCED-CREW-HANDOFF-${RUN} continue from here`
const RUNNING_NOTE = 'Sub-agents still running'
const CALL_ID = 's1'
const REPORT_CALL_ID = 'r1'
const GATE = 'child-go'

const KNOBS: HostKnobs = {
  plugins: true,
  modelRequestsFile: REQUESTS,
  scriptedContextWindow: WINDOW,
  rotation: teammateRotationOf(FORCED_AT_TOKENS),
  drainAbortCapMs: UNSETTLED_DRAIN_ABORT_CAP_MS,
}

const childReports = () => [
  {
    calls: [
      { callId: REPORT_CALL_ID, name: 'send_message', input: { to: 'parent', text: CHILD_REPORT } },
    ],
  },
  { text: 'reported' },
]

const childDispatchedOf = async (ctx: HandoffContext): Promise<RecordEvent[]> => {
  const spawned = ofType(await rowsOf(ctx), 'agent-spawned')[0]
  if (spawned === undefined) return []
  const page = await ctx.rig.plane.readEvents({
    threadId: spawned.agentId,
    afterSeq: 0,
    limit: 1_000,
    visible: false,
  })
  return ofType(page.events, 'tool-dispatched').filter((event) => event.callId === REPORT_CALL_ID)
}

const seqsOf = (events: readonly RecordEvent[], type: RecordEvent['type']): number[] =>
  ofType(events, type).map((event) => event.seq)

describeHandoff({
  name: 'a forced rotation with a running sub-agent lands without a pending, before its report',
  prompt: PROMPT,
  podRestart: 'survives',
  knobs: KNOBS,

  takeOverScripts({ sessionId }) {
    return {
      [`${sessionId}#${ROTATE_NEEDLE}@host-b`]: [{ text: HANDOFF_BRIEF }],
      [`${sessionId}#${BRIEF}@host-b`]: childReports(),
      [`${sessionId}#${CHILD_REPORT}@host-b`]: [{ text: PARENT_AFTER, usage: FRESH_USAGE }],
      [`${sessionId}#${HANDOFF_BRIEF}@host-b`]: [{ text: PARENT_TEXT, usage: FRESH_USAGE }],
    }
  },

  async start(ctx): Promise<HostProcess> {
    writeFileSync(REQUESTS, '')
    KNOBS.pluginToolGate = { tool: 'send_message', waitFor: ctx.path(GATE), phase: 'before' }
    const never = ctx.path('forced-crew-rotation-never-opens')
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [`${ctx.sessionId}#${ROTATE_NEEDLE}@host-a`]: [{ gateFile: never, text: HANDOFF_BRIEF }],
        [`${ctx.sessionId}#${PROMPT}@host-a`]: [
          {
            calls: [
              {
                callId: CALL_ID,
                name: 'agent_spawn',
                input: { agentType: 'general-purpose', intent: 'alpha', brief: BRIEF },
              },
            ],
            usage: PAST_THRESHOLD_USAGE,
          },
          { gateFile: never, text: PARENT_TEXT },
        ],
        [`${ctx.sessionId}#${BRIEF}@host-a`]: childReports(),
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the sub-agent to dispatch its gated report call',
      check: async () => (await childDispatchedOf(ctx)).length === 1,
      timeoutMs: 60_000,
    })
    await waitUntil({
      what: 'the forced rotation call to be made on host-a',
      check: async () => rotationRequestsOf({ ctx, file: REQUESTS, host: 'host-a' }).length >= 1,
      timeoutMs: 60_000,
    })
    return hostA
  },

  async inFlight(ctx) {
    const events = await rowsOf(ctx)
    expect(ofType(events, 'agent-spawned')).toHaveLength(1)
    expect(await childDispatchedOf(ctx)).toHaveLength(1)
    expect(ofType(events, 'rotation-pending')).toHaveLength(0)
    expect(ofType(events, 'rotated').length).toBeLessThanOrEqual(1)
    expect(ofType(events, 'agent-reported')).toHaveLength(0)
    expect(ofType(events, 'agent-ended')).toHaveLength(0)
  },

  async release(ctx) {
    writeFileSync(ctx.path(GATE), 'go')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the rotation to land and the report to wake the fresh context',
      check: async () => {
        const events = await rowsOf(ctx)
        return (
          ofType(events, 'rotated').length >= 1 &&
          ofType(events, 'agent-ended').length >= 1 &&
          saidOf(events, PARENT_AFTER) >= 1
        )
      },
      timeoutMs: 60_000,
    })
    const events = await rowsOf(ctx)
    const shape = {
      rotated: seqsOf(events, 'rotated'),
      reported: seqsOf(events, 'agent-reported'),
      ended: seqsOf(events, 'agent-ended'),
      pending: seqsOf(events, 'rotation-pending'),
      after: saidOf(events, PARENT_AFTER),
    }
    expect(shape).toEqual({
      rotated: [expect.any(Number)],
      reported: [expect.any(Number)],
      ended: [expect.any(Number)],
      pending: [],
      after: 1,
    })
    expect(shape.rotated[0] ?? 0).toBeLessThan(shape.reported[0] ?? 0)
    expect(shape.rotated[0] ?? 0).toBeLessThan(shape.ended[0] ?? 0)
    const rotated = ofType(events, 'rotated')[0]
    expect(rotated?.auto?.percent ?? 0).toBeGreaterThanOrEqual((FORCED_AT_TOKENS * 100) / WINDOW)
    expect(rotated?.instructions ?? '').toContain(RUNNING_NOTE)
  },

  async runs(ctx) {
    return (await rotatedOf(ctx)).length
  },
})
