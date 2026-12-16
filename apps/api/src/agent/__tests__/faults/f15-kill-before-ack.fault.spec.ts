import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from 'bun:test'
import { scopeKeyOf } from '@dltech/atlas-host'

import type { ReadEvent } from '../../testing/fault-rig'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import { callIdOf, isDoneResult } from './fault-support'

const callId = 'c1'
const callRows = ({ rows, type }: { rows: readonly ReadEvent[]; type: string }) =>
  rows.filter((row) => row.type === type && callIdOf(row) === callId)

const dispatchOf = (rows: readonly ReadEvent[]) => {
  const [row] = callRows({ rows, type: 'tool-dispatched' })
  if (row === undefined) throw new Error('no dispatch recorded')
  return row.event as { runId: string; epoch: number }
}

const journalOf = ({ ctx, rows }: { ctx: HandoffContext; rows: readonly ReadEvent[] }) => {
  const key = scopeKeyOf({ runId: dispatchOf(rows).runId, callId })
  return join(ctx.daemon.home, 'daemon', 'calls', `${key}.0`, 'state.json')
}

describeHandoff({
  name: 'F15 a committed tool result with a pending daemon acknowledgement',
  prompt: 'run then reply',
  podRestart: 'survives',
  async start(ctx) {
    const runs = ctx.path('runs')
    const gate = ctx.gate('finish')
    const host = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: { drainCapMs: 500 },
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              {
                callId,
                name: 'bash',
                input: {
                  description: 'run once',
                  command: `echo run >> ${runs}; cat ${gate}; echo done`,
                },
              },
            ],
          },
          { text: 'host a finished', gateFile: ctx.path('hold-next-model-step') },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a' })
    await ctx.waitFor('runs')
    ctx.daemon.proxy.set({ holdUpstream: true })
    await ctx.release('finish')
    const rows = await ctx.rig.waitForSeq({
      threadId: ctx.threadId,
      want: (rows) => callRows({ rows, type: 'tool-result' }).length === 1,
    })
    expect(existsSync(journalOf({ ctx, rows }))).toBe(true)
    return host
  },
  async beforeClaim(ctx) {
    ctx.daemon.proxy.clear()
  },
  async inFlight(ctx) {
    expect(
      callRows({ rows: await ctx.events(), type: 'tool-result' }).filter(isDoneResult),
    ).toHaveLength(1)
  },
  async release() {},
  async settled(ctx) {
    const events = await ctx.rig.waitForSeq({
      threadId: ctx.threadId,
      want: (rows) =>
        rows.some(
          (row) =>
            row.type === 'assistant-said' && JSON.stringify(row.event).includes('host b finished'),
        ),
    })
    await waitUntil({
      what: 'the daemon to discard the committed result',
      check: async () => !existsSync(journalOf({ ctx, rows: events })),
    })
    expect(callRows({ rows: events, type: 'tool-dispatched' })).toHaveLength(1)
    expect(callRows({ rows: events, type: 'tool-result' })).toHaveLength(1)
    expect(callRows({ rows: events, type: 'tool-result' }).filter(isDoneResult)).toHaveLength(1)
    const lease = await ctx.rig.plane.currentLease({ sessionId: ctx.sessionId })
    expect(lease.lease.epoch).toBeGreaterThan(dispatchOf(events).epoch)
    expect(await ctx.rig.labelOf(lease.lease.holderHostId)).not.toBe('host-a')
    let previous = -1
    for (const row of events) {
      const { epoch } = row.event as { epoch: number }
      expect(epoch).toBeLessThanOrEqual(lease.lease.epoch)
      expect(epoch).toBeGreaterThanOrEqual(previous)
      previous = epoch
    }
  },
  async runs(ctx) {
    return ctx.runCount('runs')
  },
})
