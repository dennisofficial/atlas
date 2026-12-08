import { TEAMMATE_RELAY_PAID_KIND } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import type { HostProcess, PanelBeats, ReadEvent } from '../../testing/fault-rig'
import { waitUntil, type HandoffContext } from '../../testing/handoff-suite'
import type { EHostFault } from '../../testing/host-faults'
import { spawnerSessionIdOf } from '../../testing/rig-seed'
import { waitForLog } from './lease-fault-support'

type TurnEnded = { turnId?: string; outcome?: string; notify?: { operatorTurn?: boolean } }

type Report = { prose: string }

type PostedInput = { event?: { type?: string; senderSessionId?: string; prose?: string } }

export const failedTurnsOf = async (ctx: HandoffContext): Promise<readonly ReadEvent[]> =>
  (await ctx.record()).filter(
    (row) => row.type === 'turn-ended' && (row.event as TurnEnded).outcome === 'failed',
  )

export const paidFactsOf = async (ctx: HandoffContext): Promise<readonly ReadEvent[]> =>
  (await ctx.record()).filter(
    (row) =>
      row.type === 'fact-recorded' &&
      (row.event as { kind?: string }).kind === TEAMMATE_RELAY_PAID_KIND,
  )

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

export const relayRowsOf = async (ctx: HandoffContext): Promise<Report[]> => {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const before = await recordReportsOf(ctx)
    const pending = await inboxReportsOf(ctx)
    const after = await recordReportsOf(ctx)
    if (after.length === before.length) return [...after, ...pending]
  }
  throw new Error('the spawner record kept moving while the reports were counted')
}

const takeOverHolds = new Map<string, PanelBeats>()

export const holdTakeOver = async (ctx: HandoffContext): Promise<void> => {
  takeOverHolds.set(
    ctx.sessionId,
    ctx.rig.panelBeats({ sessionId: ctx.sessionId, ttlMs: 5_000, everyMs: 250 }),
  )
}

export const releaseTakeOver = async (ctx: HandoffContext): Promise<void> => {
  await takeOverHolds.get(ctx.sessionId)?.stop()
  takeOverHolds.delete(ctx.sessionId)
}

export const startFailingTeammate = async (args: {
  ctx: HandoffContext
  fault: EHostFault
  marker: string
}): Promise<HostProcess> => {
  const hostA = await args.ctx.rig.spawnHost({
    label: 'host-a',
    daemonUrl: args.ctx.daemon.url,
    workspace: args.ctx.workspace,
    knobs: { fault: args.fault },
    scripts: { [args.ctx.sessionId]: [{ throws: new Error('the model exploded') }] },
  })
  await args.ctx.rig.claim({ sessionId: args.ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
  await waitForLog({ host: hostA, text: args.marker, timeoutMs: 30_000 })
  return hostA
}

export const expectOneFailedTurn = async (ctx: HandoffContext): Promise<void> => {
  const failed = await failedTurnsOf(ctx)
  expect(failed).toHaveLength(1)
  expect((failed[0]?.event as TurnEnded | undefined)?.notify?.operatorTurn).toBe(false)
}

export const expectReportedOnceAndPaid = async (ctx: HandoffContext): Promise<void> => {
  await waitUntil({
    what: 'the spawner to get the teammate failure report and the debt to be paid',
    check: async () => (await relayRowsOf(ctx)).length > 0 && (await paidFactsOf(ctx)).length > 0,
  })
  const rows = await relayRowsOf(ctx)
  expect(rows).toHaveLength(1)
  expect(rows[0]?.prose).toContain('its turn failed')
  expect(await paidFactsOf(ctx)).toHaveLength(1)
  expect(await failedTurnsOf(ctx)).toHaveLength(1)
}
