import { describe, expect, it } from 'bun:test'

import { EEffort, type RecordEvent } from '@dltech/atlas-core'

import { crewOfEvents } from '..'

const stamp = (body: Record<string, unknown>, seq: number): RecordEvent =>
  ({
    ...body,
    seq,
    at: '2026-12-31T10:00:00.000Z',
    threadId: 't1',
    id: `e${seq}`,
  }) as unknown as RecordEvent

const AGENT = { agentId: 'a1', agentType: 'builder', intent: 'build it' }
const SPAWNED_ON = { ref: 'anthropic/a', label: 'A', effort: EEffort.High, fast: false }
const PICKED = { ref: 'openai/b', label: 'B', effort: EEffort.Low, fast: true }

const spawned = stamp({ ...AGENT, type: 'agent-spawned', mode: 'fresh', model: SPAWNED_ON }, 1)
const picked = stamp({ type: 'agent-model-set', agentId: 'a1', model: PICKED }, 2)
const restarted = stamp({ ...AGENT, type: 'agent-restarted', via: 'message' }, 3)

describe('the model of a crew row', () => {
  it('is the one the spawn recorded', () => {
    expect(crewOfEvents([spawned])[0]?.model).toEqual(SPAWNED_ON)
  })

  it('follows a pick and survives a restart', () => {
    expect(crewOfEvents([spawned, picked])[0]?.model).toEqual(PICKED)
    expect(crewOfEvents([spawned, picked, restarted])[0]?.model).toEqual(PICKED)
  })

  it('makes no row for an agent nobody spawned', () => {
    expect(crewOfEvents([picked])).toEqual([])
  })
})
