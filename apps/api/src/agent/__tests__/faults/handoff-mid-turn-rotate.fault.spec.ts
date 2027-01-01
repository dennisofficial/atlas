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
import { recordedRequestsOf, type RecordedModelRequest } from '../../testing/model-requests'

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const REQUESTS = join(tmpdir(), `atlas-mid-turn-rotate-requests-${RUN}.jsonl`)

const PROMPT = `MID-TURN-ROTATE-${RUN} list the files in this workspace`
const ROTATE_NEEDLE = 'You write your own handoff brief'
const ROTATED_NEEDLE = 'This thread was rotated'
const BRIEF = `${ROTATED_NEEDLE}. BRIEF-${RUN} the next step is the reply`
const FINAL = `FINAL-${RUN} the turn answered after the rotation`
const HOST_A_ANSWER = `HOST-A-${RUN} must never answer`
const TOOL_CALL_ID = 'c1'
const WINDOW = 1_000
const STEP_ONE_USAGE = { inputTokens: 950, outputTokens: 10 }
const STEP_TWO_USAGE = { inputTokens: 100, outputTokens: 20 }

const KNOBS: HostKnobs = {
  modelRequestsFile: REQUESTS,
  scriptedContextWindow: WINDOW,
  drainAbortCapMs: UNSETTLED_DRAIN_ABORT_CAP_MS,
}

const rowsOf = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  (await ctx.record()).map((row) => row.event as RecordEvent)

const ofType = <T extends RecordEvent['type']>(
  events: readonly RecordEvent[],
  type: T,
): Extract<RecordEvent, { type: T }>[] =>
  events.filter((event): event is Extract<RecordEvent, { type: T }> => event.type === type)

const rotationsOf = async (ctx: HandoffContext): Promise<RecordEvent[]> =>
  ofType(await rowsOf(ctx), 'rotated')

const requestsOf = (args: { ctx: HandoffContext; host: string }): RecordedModelRequest[] =>
  recordedRequestsOf(REQUESTS).filter(
    (request) => request.sessionId === args.ctx.sessionId && request.host === args.host,
  )

const rotationRequestsOf = (args: { ctx: HandoffContext; host: string }): RecordedModelRequest[] =>
  requestsOf(args).filter((request) => JSON.stringify(request.assembled).includes(ROTATE_NEEDLE))

const saidOf = (events: readonly RecordEvent[], text: string): number =>
  ofType(events, 'assistant-said').filter((event) => JSON.stringify(event).includes(text)).length

const expectOneReplyAfterTheRotation = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the turn to answer after the rotation',
    check: async () => {
      const rows = await rowsOf(ctx)
      return saidOf(rows, FINAL) >= 1 && ofType(rows, 'turn-ended').length >= 1
    },
  })
  const events = await rowsOf(ctx)
  expect(saidOf(events, FINAL)).toBe(1)
  expect(saidOf(events, HOST_A_ANSWER)).toBe(0)
  expect(ofType(events, 'run-failed')).toHaveLength(0)
  expect(ofType(events, 'turn-ended').length).toBeGreaterThanOrEqual(1)
  expect(rotationRequestsOf({ ctx, host: 'host-b' }).length).toBeLessThanOrEqual(1)
}

describeHandoff({
  name: 'an automatic rotation lands once mid-turn across a host kill',
  prompt: PROMPT,
  knobs: KNOBS,
  podRestart: 'survives',

  takeOverScripts({ sessionId }) {
    return {
      [`${sessionId}#${ROTATE_NEEDLE}@host-b`]: [{ text: BRIEF }],
      [`${sessionId}#${ROTATED_NEEDLE}`]: [{ text: FINAL, usage: STEP_TWO_USAGE }],
    }
  },

  async start(ctx): Promise<HostProcess> {
    writeFileSync(REQUESTS, '')
    const never = ctx.path('rotation-never-opens')
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              {
                callId: TOOL_CALL_ID,
                name: 'bash',
                input: { description: 'echo hi', command: 'echo hi' },
              },
            ],
            usage: STEP_ONE_USAGE,
          },
          { gateFile: never, text: HOST_A_ANSWER },
        ],
        [`${ctx.sessionId}#${ROTATE_NEEDLE}@host-a`]: [{ gateFile: never, text: BRIEF }],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the first step to record its scripted usage and window',
      check: async () => {
        const called = ofType(await rowsOf(ctx), 'tool-called').find(
          (event) => (event as { callId?: string }).callId === TOOL_CALL_ID,
        )
        const usage = (called as { usage?: { inputTokens?: number; contextWindow?: number } })
          ?.usage
        return usage?.inputTokens === STEP_ONE_USAGE.inputTokens && usage.contextWindow === WINDOW
      },
    })
    await waitUntil({
      what: 'the rotation call to be made on host-a',
      check: async () => rotationRequestsOf({ ctx, host: 'host-a' }).length >= 1,
    })
    return hostA
  },

  async inFlight(ctx) {
    expect((await rotationsOf(ctx)).length).toBeLessThanOrEqual(1)
    expect(ofType(await rowsOf(ctx), 'run-failed')).toHaveLength(0)
  },

  async release() {},

  async settled(ctx) {
    await waitUntil({
      what: 'the rotation to land once',
      check: async () => (await rotationsOf(ctx)).length >= 1,
    })
    const rotated = await rotationsOf(ctx)
    expect(rotated).toHaveLength(1)
    const auto = (rotated[0] as { auto?: { percent?: number } } | undefined)?.auto
    expect(typeof auto?.percent).toBe('number')
    expect(auto?.percent ?? 0).toBeGreaterThanOrEqual(85)
    await expectOneReplyAfterTheRotation(ctx)
  },

  async runs(ctx) {
    return (await rotationsOf(ctx)).length
  },
})
