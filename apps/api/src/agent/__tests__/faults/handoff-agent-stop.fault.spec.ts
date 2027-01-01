import { expect } from 'bun:test'

import { EAgentStatus, EKilledBy, type RecordEvent } from '@dltech/atlas-core'

import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import {
  describeHandoff,
  UNSETTLED_DRAIN_ABORT_CAP_MS,
  waitUntil,
  type HandoffContext,
} from '../../testing/handoff-suite'
import { EHostFault } from '../../testing/host-faults'
import { waitForLog } from './lease-fault-support'

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const PROMPT = `AGENT-STOP-${RUN} start one sub-agent`
const BRIEF = `AGENT-STOP-BRIEF-${RUN} answer the parent`
const PARENT_TEXT = `AGENT-STOP-PARENT-${RUN}`
const NEVER = '/nonexistent/never-opens'
const COMMAND = 'agent'

const KNOBS: HostKnobs = { plugins: true }

const ofType = async <T extends RecordEvent['type']>(
  ctx: HandoffContext,
  type: T,
): Promise<Extract<RecordEvent, { type: T }>[]> =>
  (await ctx.record())
    .map((row) => row.event as RecordEvent)
    .filter((event): event is Extract<RecordEvent, { type: T }> => event.type === type)

const childIdOf = async (ctx: HandoffContext): Promise<string> => {
  const spawned = (await ofType(ctx, 'agent-spawned'))[0]
  if (spawned === undefined) throw new Error('the record never carried the sub-agent')
  return spawned.agentId
}

describeHandoff({
  name: 'an operator stop of a sub-agent ends it once across a holder swap',
  prompt: PROMPT,
  podRestart: 'survives',
  knobs: KNOBS,

  takeOverScripts({ sessionId }) {
    return {
      [`${sessionId}#${PROMPT}@host-b`]: [{ text: PARENT_TEXT }, { text: PARENT_TEXT }],
      [`${sessionId}#${BRIEF}@host-b`]: [{ gateFile: NEVER, text: 'never' }],
    }
  },

  async start(ctx): Promise<HostProcess> {
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: {
        ...KNOBS,
        fault: EHostFault.CommandOutcomeHangs,
        drainAbortCapMs: UNSETTLED_DRAIN_ABORT_CAP_MS,
      },
      scripts: {
        [`${ctx.sessionId}#${PROMPT}@host-a`]: [
          {
            calls: [
              {
                callId: 's1',
                name: 'agent_spawn',
                input: { agentType: 'general-purpose', intent: 'alpha', brief: BRIEF },
              },
            ],
          },
          { text: PARENT_TEXT },
          { text: PARENT_TEXT },
        ],
        [`${ctx.sessionId}#${BRIEF}@host-a`]: [{ gateFile: NEVER, text: 'never' }],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the turn that spawned the sub-agent to end',
      check: async () => (await ofType(ctx, 'turn-ended')).length === 1,
      timeoutMs: 60_000,
    })
    await ctx.rig.plane.post({
      sessionId: ctx.sessionId,
      kind: `command:${COMMAND}`,
      payload: JSON.stringify({ action: 'stop', agentId: await childIdOf(ctx) }),
    })
    await ctx.rig.wake(ctx.sessionId)
    await waitForLog({ host: hostA, text: 'fault: command outcome hangs', timeoutMs: 60_000 })
    return hostA
  },

  async inFlight() {},

  async release() {},

  async settled(ctx) {
    await waitUntil({
      what: 'the new holder to record the stopped sub-agent',
      check: async () => (await ofType(ctx, 'agent-ended')).length > 0,
      timeoutMs: 60_000,
    })
    expect(await ofType(ctx, 'agent-ended')).toMatchObject([
      {
        agentId: await childIdOf(ctx),
        status: EAgentStatus.Stopped,
        killedBy: EKilledBy.User,
      },
    ])
  },

  async runs(ctx) {
    return (await ofType(ctx, 'agent-ended')).length
  },
})
