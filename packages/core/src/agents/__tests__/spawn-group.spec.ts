import { describe, expect, it } from 'bun:test'

import { toCallId, toEventId, toRunId, toThreadId } from '../../events/ids'
import type { Hash, RecordEvent } from '../../record/event'
import { spawnStepKeyOf, spawnsInStepOf } from '../spawn-group'

const makeLog = () => {
  let seq = 0
  const envelope = () => {
    seq += 1
    return {
      id: toEventId(`event-${seq}`),
      seq,
      threadId: toThreadId('t1'),
      runId: toRunId('run-1'),
      depth: 0,
      at: new Date(0).toISOString(),
      epoch: 1,
      prevHash: 'a'.repeat(64) as Hash,
    }
  }
  return {
    called: (args: { name: string; ordinal: number }): RecordEvent => ({
      ...envelope(),
      type: 'tool-called',
      callId: toCallId(`call-${seq}`),
      name: args.name,
      input: {},
      ordinal: args.ordinal,
    }),
    said: (): RecordEvent => ({
      ...envelope(),
      type: 'assistant-said',
      parts: [{ type: 'text', text: 'a step' }],
    }),
    resulted: (args: { name: string }): RecordEvent => ({
      ...envelope(),
      type: 'tool-result',
      callId: toCallId(`call-${seq}`),
      name: args.name,
    }),
  }
}

describe('spawnsInStepOf', () => {
  it('counts a lone spawn as one', () => {
    const log = makeLog()
    const events = [log.said(), log.called({ name: 'agent_spawn', ordinal: 0 })]

    expect(spawnsInStepOf(events)).toBe(1)
  })

  it('counts the three spawns of one step', () => {
    const log = makeLog()
    const events = [
      log.said(),
      log.called({ name: 'agent_spawn', ordinal: 0 }),
      log.called({ name: 'agent_spawn', ordinal: 1 }),
      log.called({ name: 'agent_spawn', ordinal: 2 }),
    ]

    expect(spawnsInStepOf(events)).toBe(3)
  })

  it('counts only the spawns of the latest step', () => {
    const log = makeLog()
    const events = [
      log.said(),
      log.called({ name: 'agent_spawn', ordinal: 0 }),
      log.called({ name: 'agent_spawn', ordinal: 1 }),
      log.resulted({ name: 'agent_spawn' }),
      log.resulted({ name: 'agent_spawn' }),
      log.said(),
      log.called({ name: 'agent_spawn', ordinal: 0 }),
    ]

    expect(spawnsInStepOf(events)).toBe(1)
  })

  it('counts a spawn among other tools of the same step', () => {
    const log = makeLog()
    const events = [
      log.said(),
      log.called({ name: 'read', ordinal: 0 }),
      log.called({ name: 'agent_spawn', ordinal: 1 }),
      log.called({ name: 'grep', ordinal: 2 }),
      log.called({ name: 'agent_spawn', ordinal: 3 }),
    ]

    expect(spawnsInStepOf(events)).toBe(2)
  })

  it('counts no spawn when the log holds only other tools', () => {
    const log = makeLog()
    const events = [log.said(), log.called({ name: 'read', ordinal: 0 })]

    expect(spawnsInStepOf(events)).toBe(0)
  })
})

describe('spawnStepKeyOf', () => {
  it('names the step by the call id of its first tool call', () => {
    const log = makeLog()
    const events = [
      log.said(),
      log.called({ name: 'agent_spawn', ordinal: 0 }),
      log.called({ name: 'agent_spawn', ordinal: 1 }),
    ]

    expect(spawnStepKeyOf(events)).toBe('call-2')
  })

  it('takes the first call of the step, even when it is not a spawn', () => {
    const log = makeLog()
    const events = [
      log.said(),
      log.called({ name: 'read', ordinal: 0 }),
      log.called({ name: 'agent_spawn', ordinal: 1 }),
    ]

    expect(spawnStepKeyOf(events)).toBe('call-2')
  })

  it('names the latest step, not the first one in the log', () => {
    const log = makeLog()
    const events = [
      log.said(),
      log.called({ name: 'agent_spawn', ordinal: 0 }),
      log.resulted({ name: 'agent_spawn' }),
      log.said(),
      log.called({ name: 'agent_spawn', ordinal: 0 }),
    ]

    expect(spawnStepKeyOf(events)).toBe('call-5')
  })

  it('names no step when the log holds no tool call', () => {
    const log = makeLog()

    expect(spawnStepKeyOf([log.said()])).toBeUndefined()
  })
})
