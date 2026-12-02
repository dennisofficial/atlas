import { describe, expect, it } from 'bun:test'

import {
  composeCommands,
  defineCommand,
  ECommandGroup,
  ECommandRunsIn,
  type CommandHandler,
} from '@dltech/atlas-commands'
import {
  chainEvents,
  inboxEventPayloadOf,
  toRunId,
  toThreadId,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { flushUntil, makeRig, seedSession, SESSION } from './holder-rig'
import { THREAD_ID } from './rotation-rig'

const AT = '2026-11-23T12:00:00.000Z'

describe('childrenRunning in the command context', () => {
  it('reaches a host command handler', async () => {
    const seen: number[] = []
    const agents: number[] = []
    const probe = defineCommand({
      spec: {
        name: 'probe',
        summary: 'Report how many sub-agents run',
        group: ECommandGroup.Context,
        args: z.strictObject({}),
        runsIn: ECommandRunsIn.Host,
      },
    })
    const handler: CommandHandler<unknown> = async (context) => {
      seen.push(context.runningChildren())
      agents.push(context.runningAgents().length)
      return { kind: 'done' }
    }
    const rig = await makeRig({
      commands: composeCommands([probe]),
      commandHandlers: new Map([[probe.inboxKind, handler]]),
    })
    await seedSession(rig)
    await rig.holder.start()

    await rig.plane.post({ sessionId: SESSION, kind: probe.inboxKind, payload: '{}' })
    await rig.wake()
    await flushUntil({
      check: async () => seen.length === 1,
      clock: rig.clock,
      advanceMs: 2_000,
      attempts: 200,
    })

    expect(seen).toEqual([0])
    expect(agents).toEqual([0])
  }, 20_000)
})

describe('a pending rotation and the last sub-agent report', () => {
  const reported = {
    type: 'agent-reported',
    agentId: toThreadId('agent-1'),
    agentType: 'explore',
    intent: 'find the callers',
    prose: 'found the callers',
  } as const

  const seeded = [
    { type: 'workspace-prepared' },
    { type: 'user-said', text: 'do the work' },
    {
      type: 'assistant-said',
      parts: [{ type: 'text', text: 'work so far' }],
      usage: { inputTokens: 900, outputTokens: 0, contextWindow: 1_000 },
    },
    {
      type: 'rotation-pending',
      agents: [{ agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' }],
      auto: { percent: 90 },
    },
  ] as const

  it('rotates before the report lands, so the report wakes the turn in the fresh context', async () => {
    const rig = await makeRig({
      rotation: { autoRotateAtPercent: 50 },
      script: [{ text: 'the brief' }, { text: 'noted the report' }],
    })
    await seedSession(rig)
    const posted = await rig.plane.post({
      sessionId: SESSION,
      kind: 'event',
      payload: inboxEventPayloadOf({ event: reported, clientId: 'report:1' }),
    })
    const { epoch } = await rig.plane.grant({ sessionId: SESSION, hostId: 9001 })
    const outcome = await rig.plane.append({
      threadId: THREAD_ID,
      epoch,
      events: chainEvents({
        threadId: THREAD_ID,
        runId: toRunId('seed-run'),
        epoch,
        at: AT,
        bodies: seeded as readonly RecordEventBody[],
        from: await rig.plane.head({ threadId: THREAD_ID }),
      }),
    })
    if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
    await rig.plane.revoke({ sessionId: SESSION, wantsHolder: true })

    await rig.holder.start()
    await rig.wake()
    const settled = await flushUntil({
      check: async () => {
        const types = (await rig.events()).map((event) => event.type)
        return types.includes('rotated') && types.includes('agent-reported')
      },
      clock: rig.clock,
      advanceMs: 500,
      attempts: 400,
    })

    expect(settled).toBe(true)
    const rows = await rig.events()
    const rotated = rows.find((event) => event.type === 'rotated')
    const report = rows.find((event) => event.type === 'agent-reported')
    expect(rows.filter((event) => event.type === 'rotated')).toHaveLength(1)
    expect(rotated?.seq).toBeLessThan(report?.seq ?? 0)
    expect(posted.inboxId).toBeGreaterThan(0)
    rig.holder.discard()
  }, 30_000)

  it('drains the report when the pending rotation is refused, instead of holding it', async () => {
    const rig = await makeRig({
      rotation: { autoRotateAtPercent: 50 },
      script: [{ throws: new Error('no handoff') }],
    })
    await seedSession(rig)
    const posted = await rig.plane.post({
      sessionId: SESSION,
      kind: 'event',
      payload: inboxEventPayloadOf({ event: reported, clientId: 'report:1' }),
    })
    const { epoch } = await rig.plane.grant({ sessionId: SESSION, hostId: 9002 })
    const outcome = await rig.plane.append({
      threadId: THREAD_ID,
      epoch,
      events: chainEvents({
        threadId: THREAD_ID,
        runId: toRunId('seed-run'),
        epoch,
        at: AT,
        bodies: seeded as readonly RecordEventBody[],
        from: await rig.plane.head({ threadId: THREAD_ID }),
      }),
    })
    if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
    await rig.plane.revoke({ sessionId: SESSION, wantsHolder: true })

    await rig.holder.start()
    await rig.wake()
    const delivered = await flushUntil({
      check: async () => {
        const types = (await rig.events()).map((event) => event.type)
        return types.includes('agent-reported')
      },
      clock: rig.clock,
      advanceMs: 500,
      attempts: 400,
    })

    expect(delivered).toBe(true)
    const rows = await rig.events()
    expect(rows.filter((event) => event.type === 'rotated')).toHaveLength(0)
    expect(posted.inboxId).toBeGreaterThan(0)
    rig.holder.discard()
  }, 30_000)
})
