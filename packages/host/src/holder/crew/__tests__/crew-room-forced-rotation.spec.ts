import { describe, expect, it } from 'bun:test'

import {
  FakeTool,
  ScriptedModel,
  SequentialIds,
  fakeToolRegistry,
} from '@dltech/atlas-agent/testing'
import type { ControlPlane } from '@dltech/atlas-control'
import {
  EContextThreadKind,
  toRunId,
  type ModelPort,
  type RecordEvent,
  type RotationSettings,
  type ThreadId,
} from '@dltech/atlas-core'

import { EIntakeScope } from '../../intake-scope'
import { InboxIntake } from '../../inbox-intake'
import type { HeldRotationRecord } from '../../rotation'
import { HeldRotation } from '../../rotation'
import type { CrewRoom } from '../crew-room'
import {
  BRIEF,
  CHILD_TEXT,
  PARENT,
  SESSION,
  ofType,
  rigOf,
  roomOf,
  runtimeOf,
  spawnInStep,
  type ParentRecord,
} from './spawn-step-rig'

const THRESHOLDS = { nudgeAtTokens: 300_000, rotateAtTokens: 500_000 }
const LONG_BRIEF = `${BRIEF} ${'x'.repeat(40_000)}`
const CHILD_BRIEF = `the child brief ${'y'.repeat(10_000)}`

const probing = (args: { text: string; call: string; inputTokens: number }) => ({
  text: args.text,
  calls: [{ callId: args.call, name: 'probe', input: {} }],
  usage: { inputTokens: args.inputTokens, outputTokens: 10 },
})

const childRoomOf = async (args: { model: ModelPort; rotation: RotationSettings }) => {
  const rig = await rigOf()
  const room = roomOf({
    plane: rig.plane,
    parent: rig.parent,
    epoch: rig.epoch,
    runtime: {
      ...runtimeOf(args.model),
      rotation: args.rotation,
      tools: fakeToolRegistry([new FakeTool('probe', 'the result')]),
    },
  })
  return { ...rig, room }
}

const settled = async (room: CrewRoom): Promise<void> => {
  for (let lap = 0; lap < 400 && room.hasRunning(); lap += 1)
    await new Promise((resolve) => setTimeout(resolve, 10))
}

const childEventsOf = async (args: {
  plane: ControlPlane
  agentId: string
}): Promise<RecordEvent[]> => {
  const page = await args.plane.readEvents({
    threadId: args.agentId as ThreadId,
    afterSeq: 0,
    limit: 500,
    visible: false,
  })
  return [...page.events]
}

describe('a sub-agent past its token thresholds', () => {
  it('is nudged once per context window and rotates before the step past the limit', async () => {
    const model = new ScriptedModel([
      probing({ text: 'first look', call: 'c1', inputTokens: 350_000 }),
      probing({ text: 'second look', call: 'c2', inputTokens: 360_000 }),
      probing({ text: 'third look', call: 'c3', inputTokens: 600_000 }),
      { text: CHILD_BRIEF },
      probing({ text: 'fresh look', call: 'c4', inputTokens: 350_000 }),
      { text: CHILD_TEXT },
    ])
    const { room, plane } = await childRoomOf({
      model,
      rotation: { autoRotateAtPercent: 0, subAgent: THRESHOLDS },
    })

    const { agentId } = await spawnInStep(() =>
      room.spawn({ agentType: 'general-purpose', intent: 'probe', prompt: LONG_BRIEF }),
    )
    await settled(room)

    const events = await childEventsOf({ plane, agentId })
    const rotated = ofType(events, 'rotated')
    const nudges = ofType(events, 'nudge').filter((event) => event.contextTokens !== undefined)
    expect(rotated).toHaveLength(1)
    expect(rotated[0]?.handoff).toBe(CHILD_BRIEF)
    expect(nudges).toHaveLength(2)
    expect(nudges[0]?.seq).toBeLessThan(rotated[0]?.seq ?? 0)
    expect(nudges[1]?.seq).toBeGreaterThan(rotated[0]?.seq ?? 0)
    expect(model.requests).toHaveLength(6)
    expect(JSON.stringify(model.requests[1]?.assembled)).toContain('Your context holds about')
    const afterRotation = JSON.stringify(model.requests[4]?.assembled)
    expect(afterRotation).toContain('the child brief')
    expect(afterRotation).not.toContain('second look')
  }, 30_000)
})

const parentRotationOf = (args: {
  parent: ParentRecord
  room: CrewRoom
  sessionKind: EContextThreadKind
}) =>
  new HeldRotation({
    record: () =>
      ({
        threadId: PARENT,
        eventCache: () => ({
          ...args.parent.record.eventCache(),
          loopsReady: async () => undefined,
        }),
        append: args.parent.record.append,
      }) as unknown as HeldRotationRecord,
    runtime: () => ({
      model: new ScriptedModel([{ text: 'the brief' }]),
      rotation: { autoRotateAtPercent: 0, sessionKind: args.sessionKind, teammate: THRESHOLDS },
      trace: undefined,
    }),
    ids: new SequentialIds(),
    runningAgents: () => args.room.runningAgents(),
    turnRunning: () => false,
    draining: () => false,
  })

const seedLargeContext = async (parent: ParentRecord) =>
  await parent.record.append({
    threadId: PARENT,
    runId: toRunId('run-seed'),
    drafts: [
      { type: 'user-said', text: 'do the work' },
      {
        type: 'assistant-said',
        parts: [{ type: 'text', text: 'work so far' }],
        usage: { inputTokens: 600_000, outputTokens: 0, contextWindow: 1_000_000 },
      },
    ],
  })

describe('a teammate main thread past its rotation threshold', () => {
  it('rotates while a sub-agent runs, and the report drains after the boundary', async () => {
    const gate = { open: false }
    const child = new ScriptedModel(
      [{ text: CHILD_TEXT, gateFile: 'go' }],
      undefined,
      () => gate.open,
    )
    const { room, plane, parent } = await childRoomOf({
      model: child,
      rotation: { autoRotateAtPercent: 0 },
    })
    await seedLargeContext(parent)
    const { agentId } = await spawnInStep(() =>
      room.spawn({ agentType: 'general-purpose', intent: 'probe', prompt: BRIEF }),
    )
    const rotation = parentRotationOf({ parent, room, sessionKind: EContextThreadKind.Teammate })

    await rotation.maybeAutoRotate()
    gate.open = true
    await settled(room)
    await new InboxIntake({
      plane,
      sessionId: SESSION,
      record: parent.record,
      threadId: PARENT,
      runId: () => toRunId('run-intake'),
      scope: EIntakeScope.Main,
      rotation,
    }).prepare()

    const rotated = ofType(parent.events, 'rotated')
    const ended = ofType(parent.events, 'agent-ended')
    expect(ofType(parent.events, 'rotation-pending')).toEqual([])
    expect(rotated).toHaveLength(1)
    expect(rotated[0]?.instructions).toContain(`Sub-agents still running: ${agentId}`)
    expect(ended).toHaveLength(1)
    expect(rotated[0]?.seq).toBeLessThan(ended[0]?.seq ?? 0)
  }, 30_000)

  it('leaves a top-level main thread with the same numbers alone', async () => {
    const gate = { open: false }
    const child = new ScriptedModel(
      [{ text: CHILD_TEXT, gateFile: 'go' }],
      undefined,
      () => gate.open,
    )
    const { room, parent } = await childRoomOf({
      model: child,
      rotation: { autoRotateAtPercent: 0 },
    })
    await seedLargeContext(parent)
    await spawnInStep(() =>
      room.spawn({ agentType: 'general-purpose', intent: 'probe', prompt: BRIEF }),
    )
    const rotation = parentRotationOf({ parent, room, sessionKind: EContextThreadKind.TopLevel })

    await rotation.maybeAutoRotate()
    gate.open = true
    await settled(room)

    expect(ofType(parent.events, 'rotated')).toEqual([])
    expect(ofType(parent.events, 'rotation-pending')).toEqual([])
  }, 30_000)
})
