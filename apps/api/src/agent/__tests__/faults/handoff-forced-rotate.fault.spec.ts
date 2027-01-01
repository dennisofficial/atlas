import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { expect } from 'bun:test'
import type { RotationSettings } from '@dltech/atlas-core'

import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import {
  describeHandoff,
  UNSETTLED_DRAIN_ABORT_CAP_MS,
  waitUntil,
  type HandoffContext,
  type HandoffScenario,
} from '../../testing/handoff-suite'
import {
  FORCED_AT_TOKENS,
  FRESH_USAGE,
  ofType,
  PAST_THRESHOLD_USAGE,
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

const PROMPT = `FORCED-ROTATE-${RUN} list the files in this workspace`
const BRIEF = `${ROTATED_NEEDLE}. FORCED-BRIEF-${RUN} the next step is the reply`
const FINAL = `FORCED-FINAL-${RUN} the turn answered after the forced rotation`
const HOST_A_ANSWER = `FORCED-HOST-A-${RUN} must never answer`
const TOOL_CALL_ID = 'c1'

const expectOneReplyAfterTheRotation = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the turn to answer after the forced rotation',
    check: async () => {
      const rows = await rowsOf(ctx)
      return saidOf(rows, FINAL) >= 1 && ofType(rows, 'turn-ended').length >= 1
    },
  })
  const events = await rowsOf(ctx)
  expect(saidOf(events, FINAL)).toBe(1)
  expect(saidOf(events, HOST_A_ANSWER)).toBe(0)
  expect(ofType(events, 'run-failed')).toHaveLength(0)
  expect(ofType(events, 'rotation-pending')).toHaveLength(0)
}

const forcedRotation = ({
  kind,
  rotation,
}: {
  kind: string
  rotation: RotationSettings
}): HandoffScenario => {
  const file = join(tmpdir(), `atlas-forced-rotate-${kind}-${RUN}.jsonl`)
  const knobs: HostKnobs = {
    modelRequestsFile: file,
    scriptedContextWindow: WINDOW,
    rotation,
    drainAbortCapMs: UNSETTLED_DRAIN_ABORT_CAP_MS,
  }
  return {
    name: `a forced rotation of a ${kind} main thread lands once mid-turn`,
    prompt: PROMPT,
    knobs,
    podRestart: 'survives',

    takeOverScripts({ sessionId }) {
      return {
        [`${sessionId}#${ROTATE_NEEDLE}@host-b`]: [{ text: BRIEF }],
        [`${sessionId}#${ROTATED_NEEDLE}`]: [{ text: FINAL, usage: FRESH_USAGE }],
      }
    },

    async start(ctx): Promise<HostProcess> {
      writeFileSync(file, '')
      const never = ctx.path('forced-rotation-never-opens')
      const hostA = await ctx.rig.spawnHost({
        label: 'host-a',
        daemonUrl: ctx.daemon.url,
        workspace: ctx.workspace,
        knobs,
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
              usage: PAST_THRESHOLD_USAGE,
            },
            { gateFile: never, text: HOST_A_ANSWER },
          ],
          [`${ctx.sessionId}#${ROTATE_NEEDLE}@host-a`]: [{ gateFile: never, text: BRIEF }],
        },
      })
      await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
      await waitUntil({
        what: 'the forced rotation call to be made on host-a',
        check: async () => rotationRequestsOf({ ctx, file, host: 'host-a' }).length >= 1,
      })
      return hostA
    },

    async inFlight(ctx) {
      expect((await rotatedOf(ctx)).length).toBeLessThanOrEqual(1)
      expect(ofType(await rowsOf(ctx), 'run-failed')).toHaveLength(0)
    },

    async release() {},

    async settled(ctx) {
      await waitUntil({
        what: 'the forced rotation to land once',
        check: async () => (await rotatedOf(ctx)).length >= 1,
      })
      const rotated = await rotatedOf(ctx)
      expect(rotated).toHaveLength(1)
      expect(rotated[0]?.instructions).toBeUndefined()
      expect(rotated[0]?.auto?.percent ?? 0).toBeGreaterThanOrEqual(
        (FORCED_AT_TOKENS * 100) / WINDOW,
      )
      await expectOneReplyAfterTheRotation(ctx)
      expect(rotationRequestsOf({ ctx, file, host: 'host-b' }).length).toBeLessThanOrEqual(1)
    },

    async runs(ctx) {
      return (await rotatedOf(ctx)).length
    },
  }
}

describeHandoff(
  forcedRotation({ kind: 'teammate', rotation: teammateRotationOf(FORCED_AT_TOKENS) }),
)
describeHandoff(
  forcedRotation({
    kind: 'top-level',
    rotation: {
      autoRotateAtPercent: 0,
      main: { nudgeAtTokens: 0, rotateAtTokens: FORCED_AT_TOKENS },
    },
  }),
)
