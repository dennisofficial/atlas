import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { expect } from 'bun:test'

import { callIdOf } from './fault-support'
import {
  describeHandoff,
  POD_EFFECT_WAIT_MS,
  waitUntil,
  type HandoffContext,
} from '../../testing/handoff-suite'
import type { HostProcess } from '../../testing/fault-rig'
import { ARTIFACT_CALLS_FILE } from '../../testing/rig-artifacts-port'

const CALL_ID = 'c1'
const KNOBS = { plugins: true, prodPorts: true }

const dispatchesOf = async (ctx: HandoffContext) =>
  (await ctx.events()).filter((row) => row.type === 'tool-dispatched' && callIdOf(row) === CALL_ID)

const resultsOf = async (ctx: HandoffContext) =>
  (await ctx.events()).filter((row) => row.type === 'tool-result' && callIdOf(row) === CALL_ID)

const interruptedOf = (row: { event: unknown }): boolean => bodyOf(row).interrupted === true

type ResultBody = {
  output?: unknown
  error?: { message: string } | undefined
  interrupted?: boolean
}

const bodyOf = (row: { event: unknown }): ResultBody => row.event as ResultBody

const folderOf = (ctx: HandoffContext): string => join(ctx.workspace, 'artifacts', 'demo')

const callsOf = (ctx: HandoffContext, prefix: string): readonly string[] => {
  const path = join(ctx.workspace, ARTIFACT_CALLS_FILE)
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line.startsWith(prefix))
}

const buildCommandOf = (ctx: HandoffContext): string => {
  const runs = ctx.path('runs')
  const gate = ctx.gate('gate')
  return `echo run >> ${runs}; cat ${gate}; mkdir -p dist; printf '<html>built</html>' > dist/index.html`
}

describeHandoff({
  name: 'an artifact push that builds in the pod',
  prompt: 'push the artifact',
  knobs: KNOBS,

  async start(ctx): Promise<HostProcess> {
    const folder = folderOf(ctx)
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'index.html'), '<html>one</html>')
    writeFileSync(
      join(folder, 'artifact.json'),
      JSON.stringify({ build: { cmd: buildCommandOf(ctx), outDir: 'dist', timeoutSec: 120 } }),
    )

    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [{ callId: CALL_ID, name: 'artifact_push', input: { name: 'demo' } }],
          },
          { text: 'host a finished' },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the push to be dispatched',
      check: async () => (await dispatchesOf(ctx)).length === 1,
    })
    await ctx.waitFor('runs', POD_EFFECT_WAIT_MS)
    return hostA
  },

  async inFlight(ctx) {
    expect(await dispatchesOf(ctx)).toHaveLength(1)
    expect(await resultsOf(ctx)).toHaveLength(0)
    expect(ctx.runCount('runs')).toBe(1)
    expect(callsOf(ctx, 'commit:')).toHaveLength(0)
  },

  async release(ctx) {
    await ctx.release('gate')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the push to report its end',
      check: async () => (await resultsOf(ctx)).length === 1,
    })
    const results = await resultsOf(ctx)
    expect(results).toHaveLength(1)
    const result = bodyOf(results[0] ?? { event: {} })
    expect(result.error).toBeUndefined()
    expect(result.output).toMatchObject({ name: 'demo', version: 1 })
    expect(await dispatchesOf(ctx)).toHaveLength(1)
    expect(callsOf(ctx, 'begin:demo')).toHaveLength(1)
    expect(callsOf(ctx, 'commit:')).toHaveLength(1)
  },

  async runs(ctx) {
    return ctx.runCount('runs')
  },

  async interrupted(ctx) {
    await waitUntil({
      what: 'the push result',
      check: async () => (await resultsOf(ctx)).length === 1,
    })
    const results = await resultsOf(ctx)
    expect(results.filter(interruptedOf)).toHaveLength(1)
    expect(await dispatchesOf(ctx)).toHaveLength(1)
    expect(ctx.runCount('runs')).toBe(1)
    expect(callsOf(ctx, 'commit:')).toHaveLength(0)
  },
})
