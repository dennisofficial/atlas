import { writeFileSync } from 'node:fs'

import type { RecordEvent } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const PROMPT = `ROTATION-PENDING-${RUN} start one sub-agent and answer`
const BRIEF = `ROTATION-PENDING-BRIEF-${RUN} work until the gate opens`
const CHILD_REPORT = `ROTATION-PENDING-REPORT-${RUN} the sub-agent finished`
const PARENT_TEXT = `ROTATION-PENDING-PARENT-${RUN} waiting for the sub-agent`
const PARENT_AFTER = `ROTATION-PENDING-AFTER-${RUN} read the report in the fresh context`
const HANDOFF_NEEDLE = 'You write your own handoff brief'
const HANDOFF_BRIEF = `ROTATION-PENDING-HANDOFF-${RUN} continue from here`
const CALL_ID = 's1'
const REPORT_CALL_ID = 'r1'
const WINDOW = 1_000
const USAGE = { inputTokens: 950, outputTokens: 10 }
const FRESH_USAGE = { inputTokens: 40, outputTokens: 10 }
const GATE = 'child-go'
const NEVER = '/nonexistent/rotation-pending-never-opens'

const KNOBS: HostKnobs = { plugins: true, scriptedContextWindow: WINDOW }

const rowsOf = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  (await ctx.record()).map((row) => row.event as RecordEvent)

const ofType = <T extends RecordEvent['type']>(
  events: readonly RecordEvent[],
  type: T,
): Extract<RecordEvent, { type: T }>[] =>
  events.filter((event): event is Extract<RecordEvent, { type: T }> => event.type === type)

const pendingOf = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  ofType(await rowsOf(ctx), 'rotation-pending')

const rotatedOf = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  ofType(await rowsOf(ctx), 'rotated')

const endedOf = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  ofType(await rowsOf(ctx), 'agent-ended')

const reportedOf = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  ofType(await rowsOf(ctx), 'agent-reported')

const saidOf = (events: readonly RecordEvent[], text: string): number =>
  ofType(events, 'assistant-said').filter((event) => JSON.stringify(event).includes(text)).length

const saidAt = (events: readonly RecordEvent[], text: string): number | undefined =>
  ofType(events, 'assistant-said').find((event) => JSON.stringify(event).includes(text))?.seq

describeHandoff({
  name: 'a pending rotation waits for the last sub-agent, then rotates before its report',
  prompt: PROMPT,
  podRestart: 'survives',
  knobs: KNOBS,

  takeOverScripts({ sessionId, ctx }) {
    return {
      [`${sessionId}#${HANDOFF_NEEDLE}@host-b`]: [{ text: HANDOFF_BRIEF }],
      [`${sessionId}#${BRIEF}@host-b`]: [
        { gateFile: ctx.path(GATE), text: 'the gate opened' },
        {
          calls: [
            {
              callId: REPORT_CALL_ID,
              name: 'send_message',
              input: { to: 'parent', text: CHILD_REPORT },
            },
          ],
        },
        { text: 'reported' },
      ],
      [`${sessionId}#${CHILD_REPORT}@host-b`]: [{ text: PARENT_AFTER, usage: FRESH_USAGE }],
    }
  },

  async start(ctx): Promise<HostProcess> {
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [`${ctx.sessionId}#${PROMPT}@host-a`]: [
          {
            calls: [
              {
                callId: CALL_ID,
                name: 'agent_spawn',
                input: { agentType: 'general-purpose', intent: 'alpha', brief: BRIEF },
              },
            ],
            usage: USAGE,
          },
          { text: PARENT_TEXT },
        ],
        [`${ctx.sessionId}#${BRIEF}@host-a`]: [{ gateFile: NEVER, text: 'never' }],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the parent to record one spawn',
      check: async () => ofType(await rowsOf(ctx), 'agent-spawned').length === 1,
      timeoutMs: 60_000,
    })
    await waitUntil({
      what: 'the turn to end with a pending rotation',
      check: async () => (await pendingOf(ctx)).length === 1,
      timeoutMs: 60_000,
    })
    return hostA
  },

  async inFlight(ctx) {
    const events = await rowsOf(ctx)
    expect(ofType(events, 'agent-spawned')).toHaveLength(1)
    expect(await pendingOf(ctx)).toHaveLength(1)
    expect(await rotatedOf(ctx)).toHaveLength(0)
    expect(await reportedOf(ctx)).toHaveLength(0)
    expect(await endedOf(ctx)).toHaveLength(0)
  },

  async release(ctx) {
    writeFileSync(ctx.path(GATE), 'go')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the rotation to land and the ending to wake the fresh turn',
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
    const rotated = ofType(events, 'rotated')
    const ended = ofType(events, 'agent-ended')
    const reported = ofType(events, 'agent-reported')
    expect(rotated).toHaveLength(1)
    expect(ended).toHaveLength(1)
    expect(reported).toHaveLength(1)
    expect(await pendingOf(ctx)).toHaveLength(1)
    expect(rotated[0]?.seq).toBeLessThan(ended[0]?.seq ?? 0)
    expect(saidOf(events, PARENT_AFTER)).toBe(1)
    expect(saidAt(events, PARENT_AFTER) ?? 0).toBeGreaterThan(ended[0]?.seq ?? 0)
  },

  async runs(ctx) {
    return (await rotatedOf(ctx)).length
  },
})
