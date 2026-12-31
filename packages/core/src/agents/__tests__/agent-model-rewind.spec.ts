import { describe, expect, it } from 'bun:test'

import { EEffort } from '../../models/effort-ladder'
import { foldHostState, initialHostState } from '../../record/checkpoint/host-state'
import { crewChildrenOf } from '../../record/checkpoint/projections'
import type { RecordEvent } from '../../record/event'
import { EAgentStart } from '../start'

const SPAWNED_ON = { ref: 'anthropic/a', label: 'A', effort: EEffort.High, fast: false }
const PICKED = { ref: 'openai/b', label: 'B', effort: EEffort.Low, fast: true }

const logOf = (bodies: readonly Record<string, unknown>[]): readonly RecordEvent[] =>
  bodies.map(
    (body, index) =>
      ({
        ...body,
        seq: index + 1,
        id: `e${index + 1}`,
        threadId: 't1',
        at: '2026-12-31T10:00:00.000Z',
      }) as unknown as RecordEvent,
  )

const LOG = logOf([
  { type: 'user-said', text: 'start one' },
  {
    type: 'agent-spawned',
    agentId: 'a1',
    agentType: 'builder',
    intent: 'build it',
    mode: EAgentStart.Fresh,
    model: SPAWNED_ON,
  },
  { type: 'user-said', text: 'go on' },
  { type: 'agent-model-set', agentId: 'a1', model: PICKED },
])

const rewoundTo = (toSeq: number): readonly RecordEvent[] =>
  logOf([...LOG, { type: 'history-rewound', toSeq }])

const childrenOf = (events: readonly RecordEvent[]) =>
  crewChildrenOf(foldHostState({ state: initialHostState, events }))

describe('a model pick and a rewind of the main thread', () => {
  it('keeps the pick when the sub-agent itself survives the rewind', () => {
    expect(childrenOf(rewoundTo(2)).map((child) => child.model)).toEqual([PICKED])
  })

  it('brings no sub-agent back when the rewind cut its spawn', () => {
    expect(childrenOf(rewoundTo(1))).toEqual([])
  })
})
