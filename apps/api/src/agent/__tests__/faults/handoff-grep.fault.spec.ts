import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from 'bun:test'

import { callIdOf } from './fault-support'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'

const CALL_ID = 'search'

const resultsOf = async (ctx: HandoffContext) =>
  (await ctx.events()).filter((row) => row.type === 'tool-result' && callIdOf(row) === CALL_ID)

async function resultOf(ctx: HandoffContext) {
  await waitUntil({
    what: 'the grep result',
    check: async () => (await resultsOf(ctx)).length > 0,
  })
  const rows = await resultsOf(ctx)
  expect(rows).toHaveLength(1)
  return rows[0]?.event
}

describeHandoff({
  name: 'a grep that reaches its output limit after takeover',
  prompt: 'find the needle',
  knobs: { plugins: true },

  async start(ctx) {
    const bin = join(ctx.daemon.home, 'bin')
    mkdirSync(bin, { recursive: true })
    const runs = ctx.path('runs')
    const gate = ctx.gate('gate')
    const script = `#!/bin/sh
printf 'run\\n' >> '${runs}'
printf 'file:1:needle before takeover\\n'
read -r release < '${gate}'
yes 'file:2:needle ${'x'.repeat(400)}' | head -c 9437184
`
    writeFileSync(join(bin, 'rg'), script, { mode: 0o755 })
    const host = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: { plugins: true },
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [{ callId: CALL_ID, name: 'grep', input: { pattern: 'needle', headLimit: 1 } }],
          },
          { text: 'done' },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a' })
    await ctx.waitFor('runs')
    return host
  },

  async inFlight(ctx) {
    expect(await resultsOf(ctx)).toHaveLength(0)
  },

  async release(ctx) {
    await ctx.release('gate')
  },

  async settled(ctx) {
    expect(await resultOf(ctx)).toMatchObject({
      output: { matches: ['file:1:needle before takeover'], truncated: true },
      modelText: expect.stringContaining('8 MiB'),
    })
  },

  async interrupted(ctx) {
    expect(await resultOf(ctx)).toMatchObject({ interrupted: true })
  },

  async runs(ctx) {
    return ctx.runCount('runs')
  },
})
