import { readFileSync, writeFileSync } from 'node:fs'

import type { RecordEvent } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import { waitUntil, type HandoffContext, type HandoffScenario } from '../../testing/handoff-suite'
import { recordedRequestsOf, type RecordedModelRequest } from '../../testing/model-requests'

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

const PROMPT = `HELD-RECORD-${RUN} start two sub-agents`
const BRIEF_ALPHA = `ALPHA-BRIEF-${RUN} answer at once`
const BRIEF_BETA = `BETA-BRIEF-${RUN} wait for the gate`
const ALPHA_TEXT = `ALPHA-DONE-${RUN}`
const BETA_TEXT = `BETA-DONE-${RUN}`
const WOKEN_TEXT = `WOKEN-ONCE-${RUN}`
const SPAWN_TURN_TEXT = 'waiting for the group'
const GATE_CALL = 'b1'
const NOTICE = 'agents-ended'

export enum EEndingOrder {
  BeforeIntake = 'before the next step intake',
  AfterIntake = 'during the next model request',
}

const requestsPath = (ctx: HandoffContext): string => ctx.path('requests.jsonl')

const parentEvents = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  (await ctx.record()).map((row) => row.event as RecordEvent)

const threadEventsOf = async (args: {
  ctx: HandoffContext
  threadId: string
}): Promise<RecordEvent[]> => {
  const page = await args.ctx.rig.plane.readEvents({
    threadId: args.threadId,
    afterSeq: 0,
    limit: 1_000,
    visible: false,
  })
  return [...page.events]
}

const ofType = <T extends RecordEvent['type']>(
  events: readonly RecordEvent[],
  type: T,
): Extract<RecordEvent, { type: T }>[] =>
  events.filter((event): event is Extract<RecordEvent, { type: T }> => event.type === type)

const childIdOf = (events: readonly RecordEvent[], intent: string): string => {
  const spawn = ofType(events, 'agent-spawned').find((event) => event.intent === intent)
  if (spawn === undefined) throw new Error(`the record never carried a sub-agent for ${intent}`)
  return spawn.agentId
}

const callOf = (event: RecordEvent): string | undefined => (event as { callId?: string }).callId

const saidOf = (events: readonly RecordEvent[], text: string): boolean =>
  events.some((event) => event.type === 'assistant-said' && JSON.stringify(event).includes(text))

const endingsOf = (
  events: readonly RecordEvent[],
  agentId: string,
): Extract<RecordEvent, { type: 'agent-ended' }>[] =>
  ofType(events, 'agent-ended').filter((event) => String(event.agentId) === agentId)

const stagedEndingOf = (events: readonly RecordEvent[], agentId: string): boolean =>
  ofType(events, 'input-posted').some((event) => {
    const body = (event as { event?: { type?: string; agentId?: string; held?: boolean } }).event
    return body?.type === 'agent-ended' && String(body.agentId) === agentId && body.held === true
  })

const noticesOf = (request: RecordedModelRequest): string[] =>
  request.assembled.messages
    .map(({ message }) => JSON.stringify(message))
    .filter((text) => text.includes(NOTICE))

const parentRequests = (ctx: HandoffContext): RecordedModelRequest[] =>
  recordedRequestsOf(requestsPath(ctx)).filter(
    (request) =>
      request.sessionId === ctx.sessionId &&
      JSON.stringify(request.assembled.messages).includes(PROMPT),
  )

const expectOneGroupedWake = (ctx: HandoffContext): void => {
  const waking = parentRequests(ctx).filter((request) => request.host === 'host-b')
  expect(waking).toHaveLength(1)
  const notices = waking.flatMap(noticesOf)
  expect(notices).toHaveLength(2)
  expect(notices[0]).toContain(ALPHA_TEXT)
  expect(notices[1]).toContain(BETA_TEXT)
}

const expectOneEndingEach = async (ctx: HandoffContext): Promise<void> => {
  const events = await parentEvents(ctx)
  const alpha = childIdOf(events, 'alpha')
  const beta = childIdOf(events, 'beta')
  expect(endingsOf(events, alpha)).toHaveLength(1)
  expect(endingsOf(events, beta)).toHaveLength(1)
}

const expectOneRelayingTurn = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the relaying turn to end',
    check: async () => ofType(await parentEvents(ctx), 'turn-ended').length === 2,
    timeoutMs: 60_000,
  })
  const events = await parentEvents(ctx)
  expect(ofType(events, 'turn-started')).toHaveLength(2)
  expect(ofType(events, 'turn-ended')).toHaveLength(2)
  expect(ctx.runCount('runs')).toBe(1)
}

const settleAfterRelease = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the parent to answer once',
    check: async () => saidOf(await parentEvents(ctx), WOKEN_TEXT),
    timeoutMs: 60_000,
  })
  await expectOneRelayingTurn(ctx)
  await expectOneEndingEach(ctx)
  expectOneGroupedWake(ctx)
}

export const heldEndingScenario = (order: EEndingOrder): HandoffScenario => {
  const knobs: HostKnobs = { plugins: true }
  const beforeIntake = order === EEndingOrder.BeforeIntake
  let startedOnBoot = ''
  return {
    name: `a held ending arrives ${order} while its sibling still runs`,
    prompt: PROMPT,
    podRestart: 'survives',
    knobs,

    takeOverScripts({ sessionId }) {
      return {
        [`${sessionId}#${PROMPT}@host-b`]: [{ text: WOKEN_TEXT }],
        [`${sessionId}#${BRIEF_BETA}@host-b`]: [{ text: BETA_TEXT }],
      }
    },

    async start(ctx): Promise<HostProcess> {
      startedOnBoot = ctx.daemon.bootId
      knobs.modelRequestsFile = requestsPath(ctx)
      writeFileSync(requestsPath(ctx), '')
      const stepGo = ctx.path('step-go')
      const runs = ctx.path('runs')
      const alphaGo = ctx.path('alpha-go')
      const spawnGo = ctx.path('spawn-go')
      const gate = ctx.gate('gate')
      const gated = `echo run >> ${runs}; cat ${gate}; echo done`
      const hostA = await ctx.rig.spawnHost({
        label: 'host-a',
        daemonUrl: ctx.daemon.url,
        workspace: ctx.workspace,
        knobs: beforeIntake
          ? { ...knobs, pluginToolGate: { tool: 'agent_list', phase: 'before', waitFor: stepGo } }
          : knobs,
        scripts: {
          [`${ctx.sessionId}#${PROMPT}@host-a`]: [
            {
              calls: [
                {
                  callId: 's1',
                  name: 'agent_spawn',
                  input: { agentType: 'general-purpose', intent: 'alpha', brief: BRIEF_ALPHA },
                },
                {
                  callId: 's2',
                  name: 'agent_spawn',
                  input: { agentType: 'general-purpose', intent: 'beta', brief: BRIEF_BETA },
                },
                { callId: 'list', name: 'agent_list', input: {} },
              ],
            },
            { gateFile: spawnGo, text: SPAWN_TURN_TEXT },
          ],
          [`${ctx.sessionId}#${BRIEF_ALPHA}@host-a`]: [{ gateFile: alphaGo, text: ALPHA_TEXT }],
          [`${ctx.sessionId}#${BRIEF_BETA}@host-a`]: [
            {
              calls: [
                {
                  callId: GATE_CALL,
                  name: 'bash',
                  input: { description: 'gated', command: gated },
                },
              ],
            },
            { text: BETA_TEXT },
          ],
        },
      })
      await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 120_000 })
      await waitUntil({
        what: 'both sub-agents to be recorded',
        check: async () => ofType(await parentEvents(ctx), 'agent-spawned').length === 2,
        timeoutMs: 120_000,
      })
      await waitUntil({
        what: 'the second sub-agent to reach its gated call',
        check: async () => ctx.runCount('runs') === 1,
        timeoutMs: 120_000,
      })
      if (!beforeIntake)
        await waitUntil({
          what: 'the parent to enter the gated model request',
          check: async () =>
            readFileSync(requestsPath(ctx), 'utf8')
              .split('\n')
              .slice(0, -1)
              .filter((line) => line.includes(PROMPT)).length === 2,
          timeoutMs: 120_000,
        })
      writeFileSync(alphaGo, 'go')
      await waitUntil({
        what: 'the first ending to be staged or recorded during the spawn turn',
        check: async () => {
          const events = await parentEvents(ctx)
          const alpha = childIdOf(events, 'alpha')
          return (
            stagedEndingOf(events, alpha) ||
            endingsOf(events, alpha).some((event) => event.held === true)
          )
        },
        timeoutMs: 120_000,
      })
      if (beforeIntake) writeFileSync(stepGo, 'go')
      writeFileSync(spawnGo, 'go')
      await waitUntil({
        what: 'the spawn turn to end',
        check: async () => ofType(await parentEvents(ctx), 'turn-ended').length > 0,
        timeoutMs: 120_000,
      })
      await waitUntil({
        what: 'the held ending of the first sub-agent in the parent record',
        check: async () => {
          const events = await parentEvents(ctx)
          return endingsOf(events, childIdOf(events, 'alpha')).some((event) => event.held === true)
        },
        timeoutMs: 120_000,
      })
      return hostA
    },

    async inFlight(ctx) {
      const events = await parentEvents(ctx)
      const alpha = childIdOf(events, 'alpha')
      const beta = childIdOf(events, 'beta')
      expect(saidOf(events, SPAWN_TURN_TEXT)).toBe(true)
      const held = endingsOf(events, alpha)
      expect(held).toHaveLength(1)
      expect(held[0]?.held).toBe(true)
      const visible = parentRequests(ctx)
        .filter((request) => request.host === 'host-a')
        .flatMap(noticesOf)
      if (beforeIntake) expect(visible).toEqual([expect.stringContaining(ALPHA_TEXT)])
      else expect(stagedEndingOf(events, alpha)).toBe(true)
      expect(endingsOf(events, beta)).toHaveLength(0)
      expect(ofType(events, 'turn-started')).toHaveLength(1)
      expect(ctx.runCount('runs')).toBe(1)
    },

    async release(ctx) {
      const gatedCommandDiedWithThePod = ctx.daemon.bootId !== startedOnBoot
      if (!gatedCommandDiedWithThePod) await ctx.release('gate')
    },

    settled: settleAfterRelease,

    async runs(ctx) {
      return ctx.runCount('runs')
    },

    async interrupted(ctx) {
      await waitUntil({
        what: 'the restarted pod to report the gated call interrupted',
        check: async () => {
          const beta = childIdOf(await parentEvents(ctx), 'beta')
          const events = await threadEventsOf({ ctx, threadId: beta })
          return events.some(
            (event) =>
              event.type === 'tool-result' &&
              callOf(event) === GATE_CALL &&
              (event as { interrupted?: boolean }).interrupted === true,
          )
        },
        timeoutMs: 60_000,
      })
      await settleAfterRelease(ctx)
    },
  }
}
