import { describe, expect, it } from 'bun:test'

import {
  chainEvents,
  toRunId,
  type LogHead,
  type RecordEventBody,
  type RecordEvent,
} from '@dltech/atlas-core'

import { SessionRecord } from '../record/record-adapter'
import { makeRig, seedSession, SESSION } from './holder-rig'
import { THREAD_ID } from './rotation-rig'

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
    expect(projected.events.map((event) => event.type)).toEqual([
      'rotated',
      'assistant-said',
      'user-said',
    ])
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
