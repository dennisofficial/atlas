import { describe, expect, it } from 'bun:test'

import { ScriptedModel, SequentialIds } from '@dltech/atlas-agent/testing'
import { toRunId, type EventDraft, type RecordEvent } from '@dltech/atlas-core'

import { WindowNotLoadedError } from '../record/record-window'
import { HeldRotation, type HeldRotationRecord } from '../rotation'
import { fakeEventCache } from './fake-event-cache'
import { RecordingLog, THREAD_ID } from './rotation-rig'

const AT = '2026-11-23T12:00:00.000Z'

const stamped = (draft: EventDraft, seq: number): RecordEvent =>
  ({
    ...draft,
    seq,
    id: `event-${seq}`,
    threadId: THREAD_ID,
    runId: toRunId('run-1'),
    epoch: 1,
    at: AT,
  }) as unknown as RecordEvent

const patchOf = (args: { loads: boolean }) => {
  const events: RecordEvent[] = [
    stamped({ type: 'user-said', text: 'do the work' }, 0),
    stamped(
      {
        type: 'assistant-said',
        parts: [{ type: 'text', text: 'work so far' }],
        usage: { inputTokens: 900, outputTokens: 0, contextWindow: 1_000 },
      },
      1,
    ),
    stamped(
      { type: 'rotation-pending', agents: [{ agentId: 'agent-1' }], auto: { percent: 90 } },
      2,
    ),
  ]
  let loaded = false
  let loads = 0
  const record = {
    threadId: THREAD_ID,
    eventCache: () => ({
      ...fakeEventCache({ events: () => events }),
      loopsReady: async () => {
        loads += 1
        if (!args.loads) throw new Error('the record could not be read')
        loaded = true
      },
      visibleLoopEvents: () => {
        if (!loaded) throw new WindowNotLoadedError()
        return events
      },
    }),
    append: async ({ drafts }: { drafts: readonly EventDraft[] }) => {
      for (const draft of drafts) events.push(stamped(draft, events.length))
      return []
    },
  } as unknown as HeldRotationRecord
  return { record, loads: () => loads, events }
}

const rotationOver = (args: { log: RecordingLog; record: HeldRotationRecord }) =>
  new HeldRotation({
    record: () => args.record,
    runtime: () => ({
      model: new ScriptedModel([{ text: 'the brief' }]),
      rotation: { autoRotateAtPercent: 50 },
    }),
    ids: new SequentialIds(),
    runningAgents: () => [],
    turnRunning: () => false,
    draining: () => false,
    log: args.log,
  })

describe('a pending rotation over a checkpoint-backed record', () => {
  it('loads the record before it reads the pending state', async () => {
    const log = new RecordingLog()
    const patch = patchOf({ loads: true })

    await rotationOver({ log, record: patch.record }).releasePending()

    expect(log.warnings()).toEqual([])
    expect(patch.loads()).toBeGreaterThan(0)
    expect(patch.events.at(-1)?.type).toBe('rotated')
  })

  it('keeps the last sub-agent output queued when the record cannot be read', async () => {
    const log = new RecordingLog()
    const patch = patchOf({ loads: false })

    const held = await rotationOver({ log, record: patch.record }).holdBeforeIntake({
      delivering: ['agent-1'],
    })

    expect([...held]).toEqual(['agent-1'])
    expect(log.warnings().length).toBeGreaterThan(0)
  })
})
