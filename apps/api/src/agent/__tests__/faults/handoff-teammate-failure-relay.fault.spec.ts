import { expect } from 'bun:test'

import type { HostProcess, ReadEvent } from '../../testing/fault-rig'
import { describeHandoff, waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import { EHostFault } from '../../testing/host-faults'
import { spawnerSessionIdOf } from '../../testing/rig-seed'
import { waitForLog } from './lease-fault-support'

const RELAY_HANGS = 'fault: report to spawner hangs'

type TurnEnded = { turnId?: string; outcome?: string; notify?: { operatorTurn?: boolean } }

const failedTurnsOf = async (ctx: HandoffContext): Promise<readonly ReadEvent[]> =>
  (await ctx.record()).filter(
    (row) => row.type === 'turn-ended' && (row.event as TurnEnded).outcome === 'failed',
  )

type Report = { prose: string }

type PostedInput = { event?: { type?: string; senderSessionId?: string; prose?: string } }

const recordReportsOf = async (ctx: HandoffContext): Promise<Report[]> => {
  const spawnerId = spawnerSessionIdOf(ctx.sessionId)
  const page = await ctx.rig.plane.readEvents({
    threadId: `thread-${spawnerId}`,
    afterSeq: 0,
    limit: 1_000,
    visible: false,
  })
  return page.events
    .filter((row) => row.type === 'input-posted')
    .map((row) => (row as PostedInput).event)
    .filter((event) => event?.type === 'agent-reported' && event.senderSessionId === ctx.sessionId)
    .map((event) => ({ prose: event?.prose ?? '' }))
}

const inboxReportsOf = async (ctx: HandoffContext): Promise<Report[]> => {
  const rows = await ctx.rig.plane.readInbox({
    sessionId: spawnerSessionIdOf(ctx.sessionId),
    afterId: 0,
    limit: 200,
  })
  const clientIdPrefix = `teammate-turn-failed:${ctx.sessionId}:`
  return rows
    .filter((row) => row.payload.includes(clientIdPrefix) && row.payload.includes('agent-reported'))
    .map((row) => ({ prose: row.payload }))
}

const relayRowsOf = async (ctx: HandoffContext): Promise<Report[]> => {
  for (;;) {
    const before = await recordReportsOf(ctx)
    const pending = await inboxReportsOf(ctx)
    const after = await recordReportsOf(ctx)
    if (after.length === before.length) return [...after, ...pending]
  }
}

describeHandoff({
  name: 'a failed teammate turn relayed to its spawner',
  prompt: 'fail this teammate turn',
  teammate: true,
  podRestart: 'survives',

  async start(ctx): Promise<HostProcess> {
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: { fault: EHostFault.ReportToSpawnerHangs },
      scripts: { [ctx.sessionId]: [{ throws: new Error('the model exploded') }] },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitForLog({ host: hostA, text: RELAY_HANGS, timeoutMs: 30_000 })
    return hostA
  },

  async inFlight(ctx) {
    const failed = await failedTurnsOf(ctx)
    expect(failed).toHaveLength(1)
    expect((failed[0]?.event as TurnEnded | undefined)?.notify?.operatorTurn).toBe(false)
  },

  async release() {},

  async settled(ctx) {
    await waitUntil({
      what: 'the spawner to get the teammate failure report',
      check: async () => (await relayRowsOf(ctx)).length > 0,
    })
    const rows = await relayRowsOf(ctx)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.prose).toContain('its turn failed')
    expect(await failedTurnsOf(ctx)).toHaveLength(1)
  },

  async runs(ctx) {
    return (await relayRowsOf(ctx)).length
  },
})
