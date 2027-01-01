import { expect } from 'bun:test'

import { EEffort, type RecordEvent } from '@dltech/atlas-core'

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
const PROMPT = `AGENT-MODEL-${RUN} start one sub-agent`
const BRIEF = `AGENT-MODEL-BRIEF-${RUN} answer the parent`
const CHILD_TEXT = `AGENT-MODEL-CHILD-${RUN}`
const PARENT_TEXT = `AGENT-MODEL-PARENT-${RUN}`
const NEVER = '/nonexistent/never-opens'
const PICK = { model: 'anthropic/claude-haiku-4-5', effort: EEffort.Low, fast: false }
const COMMAND = 'agent-model-set'

const KNOBS: HostKnobs = { plugins: true }

const parentEvents = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  (await ctx.record()).map((row) => row.event as RecordEvent)

const ofType = <T extends RecordEvent['type']>(
  events: readonly RecordEvent[],
  type: T,
): Extract<RecordEvent, { type: T }>[] =>
  events.filter((event): event is Extract<RecordEvent, { type: T }> => event.type === type)

const childIdOf = async (ctx: HandoffContext): Promise<string> => {
  const spawned = ofType(await parentEvents(ctx), 'agent-spawned')[0]
  if (spawned === undefined) throw new Error('the record never carried the sub-agent')
  return spawned.agentId
}

const childAnswered = async (ctx: HandoffContext): Promise<boolean> => {
  const page = await ctx.rig.plane.readEvents({
    threadId: await childIdOf(ctx),
    afterSeq: 0,
    limit: 1_000,
    visible: false,
  })
  return page.events.some(
    (event) => event.type === 'assistant-said' && JSON.stringify(event).includes(CHILD_TEXT),
  )
}

const picksOf = async (ctx: HandoffContext) => ofType(await parentEvents(ctx), 'agent-model-set')

const outcomesOf = async (ctx: HandoffContext) =>
  ofType(await parentEvents(ctx), 'command-applied').filter((event) => event.name === COMMAND)

describeHandoff({
  name: 'a model picked for a running sub-agent is recorded once across a holder swap',
  prompt: PROMPT,
  podRestart: 'survives',
  knobs: KNOBS,

  takeOverScripts({ sessionId }) {
    return {
      [`${sessionId}#${PROMPT}@host-b`]: [{ text: PARENT_TEXT }, { text: PARENT_TEXT }],
      [`${sessionId}#${BRIEF}@host-b`]: [{ text: CHILD_TEXT }],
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
        ],
        [`${ctx.sessionId}#${BRIEF}@host-a`]: [{ gateFile: NEVER, text: 'never' }],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the turn that spawned the sub-agent to end',
      check: async () => ofType(await parentEvents(ctx), 'turn-ended').length === 1,
      timeoutMs: 60_000,
    })
    await ctx.rig.plane.post({
      sessionId: ctx.sessionId,
      kind: `command:${COMMAND}`,
      payload: JSON.stringify({ agentId: await childIdOf(ctx), ...PICK }),
    })
    await ctx.rig.wake(ctx.sessionId)
    await waitForLog({ host: hostA, text: 'fault: command outcome hangs', timeoutMs: 60_000 })
    return hostA
  },

  async inFlight(ctx) {
    expect(await picksOf(ctx)).toHaveLength(1)
  },

  async release() {},

  async settled(ctx) {
    await waitUntil({
      what: 'the new holder to finish the command and the sub-agent',
      check: async () => (await outcomesOf(ctx)).length === 1 && (await childAnswered(ctx)),
      timeoutMs: 60_000,
    })
    expect(await picksOf(ctx)).toMatchObject([
      {
        agentId: await childIdOf(ctx),
        model: { ref: PICK.model, effort: PICK.effort, fast: PICK.fast },
      },
    ])
  },

  async runs(ctx) {
    return (await picksOf(ctx)).length
  },
})
