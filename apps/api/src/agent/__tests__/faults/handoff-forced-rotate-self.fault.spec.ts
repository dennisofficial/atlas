import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { expect } from 'bun:test'

import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import {
  describeHandoff,
  UNSETTLED_DRAIN_ABORT_CAP_MS,
  waitUntil,
} from '../../testing/handoff-suite'
import { recordedRequestsOf } from '../../testing/model-requests'
import {
  FRESH_USAGE,
  ofType,
  ROTATE_NEEDLE,
  ROTATED_NEEDLE,
  rotatedOf,
  rotationRequestsOf,
  rowsOf,
  saidOf,
  teammateRotationOf,
  WINDOW,
} from './forced-rotate-support'

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
const REQUESTS = join(tmpdir(), `atlas-self-rotate-requests-${RUN}.jsonl`)

const PROMPT = `SELF-ROTATE-${RUN} finish the sub-task, then rotate`
const INSTRUCTIONS = `SELF-INSTRUCTIONS-${RUN} keep the open review comments`
const BRIEF = `${ROTATED_NEEDLE}. SELF-BRIEF-${RUN} the next step is the reply`
const FINAL = `SELF-FINAL-${RUN} the turn went on after the requested rotation`
const HOST_A_ANSWER = `SELF-HOST-A-${RUN} must never answer`
const ROTATE_CALL_ID = 'r1'

const KNOBS: HostKnobs = {
  modelRequestsFile: REQUESTS,
  scriptedContextWindow: WINDOW,
  rotation: teammateRotationOf(0),
  drainAbortCapMs: UNSETTLED_DRAIN_ABORT_CAP_MS,
}

describeHandoff({
  name: 'a rotation the agent requests lands once with its instructions',
  prompt: PROMPT,
  knobs: KNOBS,
  podRestart: 'survives',

  takeOverScripts({ sessionId }) {
    return {
      [`${sessionId}#${ROTATE_NEEDLE}@host-b`]: [{ text: BRIEF }],
      [`${sessionId}#${ROTATED_NEEDLE}`]: [{ text: FINAL, usage: FRESH_USAGE }],
    }
  },

  async start(ctx): Promise<HostProcess> {
    writeFileSync(REQUESTS, '')
    const never = ctx.path('self-rotation-never-opens')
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
                callId: ROTATE_CALL_ID,
                name: 'rotate_context',
                input: { instructions: INSTRUCTIONS },
              },
            ],
            usage: FRESH_USAGE,
          },
          { gateFile: never, text: HOST_A_ANSWER },
        ],
        [`${ctx.sessionId}#${ROTATE_NEEDLE}@host-a`]: [{ gateFile: never, text: BRIEF }],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the requested rotation call to be made on host-a',
      check: async () => rotationRequestsOf({ ctx, file: REQUESTS, host: 'host-a' }).length >= 1,
    })
    return hostA
  },

  async inFlight(ctx) {
    const events = await rowsOf(ctx)
    expect(
      ofType(events, 'tool-called').filter((event) => event.callId === ROTATE_CALL_ID),
    ).toHaveLength(1)
    expect((await rotatedOf(ctx)).length).toBeLessThanOrEqual(1)
    expect(ofType(events, 'run-failed')).toHaveLength(0)
  },

  async release() {},

  async settled(ctx) {
    await waitUntil({
      what: 'the requested rotation to land and the turn to answer',
      check: async () => {
        const events = await rowsOf(ctx)
        return ofType(events, 'rotated').length >= 1 && saidOf(events, FINAL) >= 1
      },
    })
    const events = await rowsOf(ctx)
    const rotated = ofType(events, 'rotated')
    expect(rotated).toHaveLength(1)
    expect(rotated[0]?.instructions).toBe(INSTRUCTIONS)
    expect(rotated[0]?.auto).toBeUndefined()
    const resumed = recordedRequestsOf(REQUESTS).find(
      (request) =>
        request.sessionId === ctx.sessionId && JSON.stringify(request.assembled).includes(BRIEF),
    )
    expect(
      resumed?.assembled.messages.some((entry) => JSON.stringify(entry).includes(PROMPT)),
    ).toBe(true)
    expect(ofType(events, 'user-said')).toHaveLength(1)
    expect(saidOf(events, FINAL)).toBe(1)
    expect(saidOf(events, HOST_A_ANSWER)).toBe(0)
    expect(ofType(events, 'run-failed')).toHaveLength(0)
    const briefCalls = rotationRequestsOf({ ctx, file: REQUESTS, host: 'host-b' })
    expect(briefCalls.length).toBeLessThanOrEqual(1)
    expect(
      briefCalls.every((request) => JSON.stringify(request.assembled).includes(INSTRUCTIONS)),
    ).toBe(true)
  },

  async runs(ctx) {
    return (await rotatedOf(ctx)).length
  },
})
