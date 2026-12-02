import { describe, expect, it } from 'bun:test'

import { ScriptedModel } from '@dltech/atlas-agent/testing'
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
  type LogHead,
  type RecordEventBody,
  type RecordEvent,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { SessionRecord } from '../record/record-adapter'
import { flushUntil, makeRig, seedSession, SESSION } from './holder-rig'
import { RecordingLog, rotationOver, THREAD_ID } from './rotation-rig'

type Rig = Awaited<ReturnType<typeof makeRig>>

const AT = '2026-11-23T12:00:00.000Z'

const appendBodies = async (args: {
  rig: Rig
  epoch: number
  bodies: readonly RecordEventBody[]
}): Promise<{ head: LogHead; events: RecordEvent[] }> => {
  const from = await args.rig.plane.head({ threadId: THREAD_ID })
  const events = chainEvents({
    threadId: THREAD_ID,
    runId: toRunId('seed-run'),
    epoch: args.epoch,
    at: AT,
    bodies: args.bodies,
    from,
  })
  const outcome = await args.rig.plane.append({
    threadId: THREAD_ID,
    epoch: args.epoch,
    events,
  })
  if (!outcome.ok) throw new Error(`append refused: ${JSON.stringify(outcome.refusal)}`)
  return { head: outcome.head, events }
}

const seedOf = async (args: { rig: Rig; used: number }): Promise<number> => {
  await seedSession(args.rig)
  const { epoch } = await args.rig.plane.grant({ sessionId: SESSION, hostId: 1 })
  await appendBodies({
    rig: args.rig,
    epoch,
    bodies: [
      {
        type: 'assistant-said',
        parts: [{ type: 'text', text: 'work so far' }],
        usage: { inputTokens: args.used, outputTokens: 0, contextWindow: 1_000 },
      },
    ],
  })
  return epoch
}

describe('HeldRotation', () => {
  it('appends one rotated at the threshold, with the measured percent', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([{ type: 'rotated', handoff: 'the brief', auto: { percent: 90 } }])
  })

  it('holds below the threshold', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 95,
      model: new ScriptedModel([{ text: 'the brief' }]),
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([])
  })

  it('holds when the setting is zero', async () => {
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 0,
      model: new ScriptedModel([{ text: 'the brief' }]),
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([])
  })

  it('records one pending rotation while a child runs, and makes no model call', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const agents = [{ agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' }]
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model,
      runningAgents: () => agents,
    })

    await rotation.maybeAutoRotate()

    expect(model.requests).toEqual([])
    expect(appended).toEqual([{ type: 'rotation-pending', agents, auto: { percent: 90 } }])
  })

  it('records the pending rotation once, however often the turn ends', async () => {
    const agents = [{ agentId: 'agent-1', agentType: 'explore' }]
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([]),
      runningAgents: () => agents,
    })

    await rotation.maybeAutoRotate()
    await rotation.maybeAutoRotate()

    expect(appended).toHaveLength(1)
  })

  it('rotates the pending once the last sub-agent ends, before the report drains', async () => {
    let agents = [{ agentId: 'agent-1', agentType: 'explore', intent: 'find the callers' }]
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
      runningAgents: () => agents,
    })

    await rotation.maybeAutoRotate()
    agents = []
    await rotation.releasePending()

    expect(appended.at(-1)).toEqual({
      type: 'rotated',
      handoff: 'the brief',
      auto: { percent: 90 },
    })
  })

  it('holds the pending rotation while a turn runs', async () => {
    const model = new ScriptedModel([{ text: 'the brief' }])
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model,
      turnRunning: true,
      pending: { auto: { percent: 90 } },
    })

    await rotation.releasePending()

    expect(appended).toEqual([])
    expect(model.requests).toEqual([])
  })

  it('keeps the instructions of a manual rotate on the pending rotation', async () => {
    const { rotation, appended } = rotationOver({
      used: 0,
      atPercent: 50,
      model: new ScriptedModel([{ text: 'the brief' }]),
      pending: { instructions: 'ship the migration first' },
    })

    await rotation.releasePending()

    expect(appended).toEqual([
      {
        type: 'rotated',
        handoff: 'the brief',
        instructions: 'ship the migration first',
      },
    ])
  })

  it('appends nothing and logs the refusal when the handoff fails', async () => {
    const log = new RecordingLog()
    const { rotation, appended } = rotationOver({
      used: 900,
      atPercent: 50,
      model: new ScriptedModel([{ throws: new Error('no handoff') }]),
      log,
    })

    await rotation.maybeAutoRotate()

    expect(appended).toEqual([])
    expect(log.warnings().some((line) => line.includes('The handoff could not be written'))).toBe(
      true,
    )
  })
})

describe('SessionRecord rotation projection', () => {
  it('read() cuts at the boundary while composedEvents() keeps the whole log', async () => {
    const rig = await makeRig({})
    const epoch = await seedOf({ rig, used: 0 })
    await appendBodies({
      rig,
      epoch,
      bodies: [
        { type: 'user-said', text: 'hello' },
        { type: 'rotated', handoff: 'the brief' },
      ],
    })

    const record = await SessionRecord.open({
      plane: rig.plane,
      threadId: THREAD_ID,
      epoch,
      timers: rig.clock,
      remoteCalls: { handoff: () => {} } as never,
      daemonTools: new Set<string>(),
      nowIso: () => AT,
    })

    const projected = await record.read({ threadId: THREAD_ID })
    expect(projected.events.length).toBe(1)
    expect(projected.events[0]?.type).toBe('rotated')

    const composed = await record.composedEvents({ threadId: THREAD_ID })
    expect(composed.some((event) => event.type === 'user-said')).toBe(true)

    await appendBodies({ rig, epoch, bodies: [{ type: 'history-rewound', toSeq: 2 }] })
    const reopened = await SessionRecord.open({
      plane: rig.plane,
      threadId: THREAD_ID,
      epoch,
      timers: rig.clock,
      remoteCalls: { handoff: () => {} } as never,
      daemonTools: new Set<string>(),
      nowIso: () => AT,
    })
    const restored = await reopened.read({ threadId: THREAD_ID })
    expect(restored.events.some((event) => event.type === 'rotated')).toBe(false)
    expect(restored.events.some((event) => event.type === 'user-said')).toBe(true)
  }, 20_000)
})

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
        bodies: seeded,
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
})
