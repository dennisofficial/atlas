import { chainEvents, toRunId, toThreadId, type RecordEventBody } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import { hostFoldVersionOf } from '../../host-fold-version'
import { productionHostViews } from '../../testing/production-host-views'
import { callIdOf } from './fault-support'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import type { HostProcess, ReadEvent } from '../../testing/fault-rig'

const CALL_ID = 'ck1'
const HISTORY_EVENTS = 300
const SEED_HOST_ID = 2_000_000_100

const historyOf = (): RecordEventBody[] =>
  Array.from({ length: HISTORY_EVENTS }, (_, index) =>
    index % 2 === 0
      ? { type: 'user-said', text: `earlier ask ${index}` }
      : { type: 'assistant-said', parts: [{ type: 'text', text: `earlier reply ${index}` }] },
  )

const seedHistory = async (ctx: HandoffContext): Promise<void> => {
  const { plane } = ctx.rig
  const { epoch } = await plane.grant({ sessionId: ctx.sessionId, hostId: SEED_HOST_ID })
  const from = await plane.head({ threadId: ctx.threadId })
  const events = chainEvents({
    threadId: toThreadId(ctx.threadId),
    runId: toRunId('seed-history'),
    epoch,
    at: new Date().toISOString(),
    bodies: historyOf(),
    from,
  })
  const outcome = await plane.append({ threadId: ctx.threadId, epoch, events })
  if (!outcome.ok) throw new Error(`seeding the history was refused: ${JSON.stringify(outcome)}`)
  await plane.revoke({ sessionId: ctx.sessionId, wantsHolder: true })
}

const rowsOf = async (ctx: HandoffContext, type: string): Promise<readonly ReadEvent[]> =>
  (await ctx.record()).filter((row) => row.type === type && callIdOf(row) === CALL_ID)

const checkpointRows = async (ctx: HandoffContext) =>
  (
    await ctx.rig.plane.readCheckpoints({
      threadId: ctx.threadId,
      foldVersion: hostFoldVersionOf(productionHostViews),
    })
  ).rows

describeHandoff({
  name: 'a long thread claimed from its checkpoint',
  prompt: 'run a command that blocks on a gate',

  async start(ctx): Promise<HostProcess> {
    await seedHistory(ctx)
    const started = ctx.path('ck-started')
    const runs = ctx.path('ck-runs')
    const gate = ctx.gate('ck-gate')
    const command = `touch ${started}; echo run >> ${runs}; cat ${gate}; echo done`
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      scripts: {
        [ctx.sessionId]: [
          {
            calls: [
              {
                callId: CALL_ID,
                name: 'bash',
                input: { description: 'wait for the gate', command },
              },
            ],
          },
          { text: 'host a finished' },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'the bash call to be dispatched',
      check: async () => (await rowsOf(ctx, 'tool-dispatched')).length === 1,
    })
    await ctx.waitFor('ck-started', 30_000)
    await waitUntil({
      what: 'host a to write a checkpoint of the long thread',
      check: async () => (await checkpointRows(ctx)).length > 0,
    })
    return hostA
  },

  async inFlight(ctx) {
    expect(await rowsOf(ctx, 'tool-dispatched')).toHaveLength(1)
    expect(await rowsOf(ctx, 'tool-result')).toHaveLength(0)
    expect((await checkpointRows(ctx)).length).toBeGreaterThan(0)
  },

  async release(ctx) {
    await ctx.release('ck-gate')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the call to be answered once',
      check: async () => (await rowsOf(ctx, 'tool-result')).length === 1,
    })
    expect(await rowsOf(ctx, 'tool-dispatched')).toHaveLength(1)
    const turns = (await ctx.record()).filter((row) => row.type === 'turn-started')
    const ends = (await ctx.record()).filter((row) => row.type === 'turn-ended')
    expect(ends.length).toBeLessThanOrEqual(turns.length)
  },

  async runs(ctx) {
    return ctx.runCount('ck-runs')
  },

  async interrupted(ctx) {
    expect(await rowsOf(ctx, 'tool-dispatched')).toHaveLength(1)
  },
})
