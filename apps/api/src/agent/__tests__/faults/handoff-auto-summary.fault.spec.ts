import { existsSync } from 'node:fs'

import type { RotationSettings } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import type { HostKnobs, HostProcess } from '../../testing/fault-rig'
import {
  describeHandoff,
  waitUntil,
  type HandoffContext,
  type HandoffScenario,
} from '../../testing/handoff-suite'
import { recordedRequestsOf } from '../../testing/model-requests'
import { ofType, rowsOf } from './forced-rotate-support'

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

const PROMPT = `AUTO-SUMMARY-${RUN} write the two notes`
const SUMMARY_NEEDLE = 'You compact a coding session'
const SUMMARY_TEXT = `AUTO-SUMMARY-TEXT-${RUN} the work so far`
const FIRST_NOTE = 'a'.repeat(600)
const SECOND_NOTE = `${'b'.repeat(600)} AUTO-SUMMARY-SECOND-${RUN}`
const FINAL_NOTE = `AUTO-SUMMARY-FINAL-${RUN}`
const WINDOW = 1_000
const PAST_SUMMARY_USAGE = { inputTokens: 700, outputTokens: 10 }
const FRESH_USAGE = { inputTokens: 40, outputTokens: 10 }
const TOOL_CALL_ID = 'c1'
const SECOND_CALL_ID = 'c2'

const rotation = (): RotationSettings => ({
  autoRotateAtPercent: 0,
  summary: { enabled: true, atTokens: 600 },
})

const summariesOf = async (ctx: HandoffContext) => {
  const rows = await rowsOf(ctx)
  return ofType(rows, 'history-summarised').filter((event) => event.auto === true)
}

const summaryRequestsOf = (args: { ctx: HandoffContext; file: string; host: string }) =>
  existsSync(args.file)
    ? recordedRequestsOf(args.file).filter(
        (request) =>
          request.sessionId === args.ctx.sessionId &&
          request.host === args.host &&
          JSON.stringify(request.assembled).includes(SUMMARY_NEEDLE),
      )
    : []

const scenario = (): HandoffScenario => {
  const file = `/tmp/atlas-auto-summary-${RUN}.jsonl`
  const knobs: HostKnobs = {
    modelRequestsFile: file,
    scriptedContextWindow: WINDOW,
    rotation: rotation(),
  }
  return {
    name: 'an automatic summary of the older context lands once',
    prompt: PROMPT,
    knobs,
    podRestart: 'survives',

    takeOverScripts({ sessionId }) {
      return {
        [`${sessionId}#${SUMMARY_NEEDLE}@host-b`]: [{ text: SUMMARY_TEXT }],
        [`${sessionId}#${PROMPT}@host-b`]: [{ text: FINAL_NOTE, usage: FRESH_USAGE }],
      }
    },

    async start(ctx): Promise<HostProcess> {
      const never = ctx.path('auto-summary-never-opens')
      const hostA = await ctx.rig.spawnHost({
        label: 'host-a',
        daemonUrl: ctx.daemon.url,
        workspace: ctx.workspace,
        knobs,
        scripts: {
          [ctx.sessionId]: [{ gateFile: never, text: FINAL_NOTE }],
          [`${ctx.sessionId}#${SUMMARY_NEEDLE}@host-a`]: [{ gateFile: never, text: SUMMARY_TEXT }],
          [`${ctx.sessionId}#${PROMPT}@host-a`]: [
            {
              text: FIRST_NOTE,
              calls: [
                {
                  callId: TOOL_CALL_ID,
                  name: 'bash',
                  input: { description: 'echo hi', command: 'echo hi' },
                },
              ],
              usage: PAST_SUMMARY_USAGE,
            },
            {
              text: SECOND_NOTE,
              calls: [
                {
                  callId: SECOND_CALL_ID,
                  name: 'bash',
                  input: { description: 'echo again', command: 'echo again' },
                },
              ],
            },
            { gateFile: never, text: FINAL_NOTE },
            { gateFile: never, text: FINAL_NOTE },
          ],
        },
      })
      await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
      try {
        await waitUntil({
          what: 'the automatic summary call to be made on host-a',
          check: async () => summaryRequestsOf({ ctx, file, host: 'host-a' }).length >= 1,
        })
      } catch (error) {
        throw new Error(`${String(error)}\nhost-a logs:\n${hostA.logs().join('\n')}`)
      }
      return hostA
    },

    async inFlight() {},

    async release() {},

    async settled(ctx) {
      await waitUntil({
        what: 'the automatic summary to land once',
        check: async () => (await summariesOf(ctx)).length >= 1,
      })
      const summaries = await summariesOf(ctx)
      expect(summaries).toHaveLength(1)
      expect(summaries[0]?.summary).toContain(SUMMARY_TEXT)
      const rows = await rowsOf(ctx)
      expect(
        ofType(rows, 'history-summarised').filter((event) => event.summary?.includes(SUMMARY_TEXT)),
      ).toHaveLength(1)
      expect(summaryRequestsOf({ ctx, file, host: 'host-b' }).length).toBeLessThanOrEqual(1)
    },

    async runs(ctx) {
      return (await summariesOf(ctx)).length
    },
  }
}

describeHandoff(scenario())
