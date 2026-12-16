import { expect } from 'bun:test'

import { callIdOf } from './fault-support'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import type { HostProcess, ReadEvent } from '../../testing/fault-rig'

const CALL_ID = 'c1'
const TARGET_BYTES = 20 * 1024 * 1024
const EXIT_CODE = 42

type ToolOutput = { stdout?: string; exitCode?: number; truncated?: boolean }

const markerOf = (ctx: HandoffContext): string => `BIGOUT-TAIL-${ctx.sessionId}`

const rowsOf = async (args: { ctx: HandoffContext; type: string }): Promise<readonly ReadEvent[]> =>
  (await args.ctx.events()).filter((row) => row.type === args.type && callIdOf(row) === CALL_ID)

const dispatchesOf = (ctx: HandoffContext) => rowsOf({ ctx, type: 'tool-dispatched' })

const resultsOf = (ctx: HandoffContext) => rowsOf({ ctx, type: 'tool-result' })

const outputOf = (row: ReadEvent | undefined): ToolOutput =>
  (row?.event as { output?: ToolOutput } | undefined)?.output ?? {}

const interruptedOf = (row: ReadEvent | undefined): boolean =>
  (row?.event as { interrupted?: boolean } | undefined)?.interrupted === true

const finishedOf = (row: ReadEvent): boolean =>
  !interruptedOf(row) && outputOf(row).exitCode !== undefined

describeHandoff({
  name: 'a bash call whose foreground output is far larger than the link can carry',
  prompt: 'stream a huge output then exit with a marker',

  async start(ctx): Promise<HostProcess> {
    const started = ctx.path('started')
    const emitted = ctx.path('emitted')
    const runs = ctx.path('runs')
    const gate = ctx.gate('gate')
    const marker = markerOf(ctx)
    const command = [
      `touch ${started}`,
      `echo run >> ${runs}`,
      `yes 0123456789ABCDEF | head -c ${TARGET_BYTES}`,
      `printf '\\n%s\\n' '${marker}'`,
      `touch ${emitted}`,
      `cat ${gate} > /dev/null`,
      `exit ${EXIT_CODE}`,
    ].join('; ')
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              { callId: CALL_ID, name: 'bash', input: { description: 'stream huge', command } },
            ],
          },
          { text: 'host a finished' },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the bash call to be dispatched',
      check: async () => (await dispatchesOf(ctx)).length === 1,
    })
    await ctx.waitFor('started', 30_000)
    await ctx.waitFor('emitted', 60_000)
    return hostA
  },

  async inFlight(ctx) {
    expect(await dispatchesOf(ctx)).toHaveLength(1)
    expect(await resultsOf(ctx)).toHaveLength(0)
  },

  async release(ctx) {
    await ctx.release('gate')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the huge-output bash call to settle exactly once',
      check: async () => (await resultsOf(ctx)).filter(finishedOf).length === 1,
      timeoutMs: 60_000,
    })
    const results = await resultsOf(ctx)
    expect(results).toHaveLength(1)
    const output = outputOf(results[0])
    expect(interruptedOf(results[0])).toBe(false)
    expect(output.exitCode).toBe(EXIT_CODE)
    const stdout = output.stdout ?? ''
    expect(output.truncated).toBe(true)
    expect(stdout.trimEnd().endsWith(markerOf(ctx))).toBe(true)
    expect(stdout.length).toBeLessThan(100_000)
    expect(await dispatchesOf(ctx)).toHaveLength(1)
  },

  async runs(ctx) {
    return ctx.runCount('runs')
  },

  async interrupted(ctx) {
    await waitUntil({
      what: 'the huge-output bash call to report its interruption',
      check: async () => (await resultsOf(ctx)).length === 1,
      timeoutMs: 60_000,
    })
    const results = await resultsOf(ctx)
    expect(results).toHaveLength(1)
    expect(interruptedOf(results[0])).toBe(true)
    expect(await dispatchesOf(ctx)).toHaveLength(1)
  },
})
