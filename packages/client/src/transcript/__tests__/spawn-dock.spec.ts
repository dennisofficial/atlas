import { describe, expect, it } from 'bun:test'

import { EAgentStatus, recordEventSchema, type Event, type RecordEvent } from '@dltech/atlas-core'

import { spawnItemsOf, type SpawnItem } from '../spawns'
import { SPAWN_LIST_CAP, SPAWN_TILE_CAP, spawnCapOf, spawnDockOf } from '../spawn-dock'

const HASH = '0'.repeat(64)

const at = (seconds: number): string => `2026-10-22T10:00:${String(seconds).padStart(2, '0')}.000Z`

const eventOf = (args: { seq: number; at: string; body: Record<string, unknown> }): RecordEvent =>
  recordEventSchema.parse({
    id: `evt_${args.seq}`,
    seq: args.seq,
    threadId: 'thr_main',
    runId: 'run_1',
    depth: 0,
    at: args.at,
    epoch: 0,
    prevHash: HASH,
    ...args.body,
  }) as RecordEvent

const turnStarted = (args: { seq: number; turnId: string; seconds: number }): RecordEvent =>
  eventOf({
    seq: args.seq,
    at: at(args.seconds),
    body: { type: 'turn-started', turnId: args.turnId, cause: 'input' },
  })

const turnEnded = (args: { seq: number; turnId: string; seconds: number }): RecordEvent =>
  eventOf({
    seq: args.seq,
    at: at(args.seconds),
    body: { type: 'turn-ended', turnId: args.turnId, outcome: 'completed', by: 'agent' },
  })

const spawned = (args: {
  seq: number
  seconds: number
  agentId: string
  agentType?: string
}): RecordEvent =>
  eventOf({
    seq: args.seq,
    at: at(args.seconds),
    body: {
      type: 'agent-spawned',
      agentId: args.agentId,
      agentType: args.agentType ?? 'explore',
      intent: 'vault audit',
      mode: 'fresh',
    },
  })

const ended = (args: { seq: number; seconds: number; agentId: string }): RecordEvent =>
  eventOf({
    seq: args.seq,
    at: at(args.seconds),
    body: {
      type: 'agent-ended',
      agentId: args.agentId,
      agentType: 'explore',
      intent: 'vault audit',
      status: EAgentStatus.Finished,
      prose: 'Found 3 issues',
      turns: 2,
      toolCalls: 5,
    },
  })

const dockOf = (events: readonly RecordEvent[]) =>
  spawnDockOf({ items: spawnItemsOf({ events: events as readonly Event[] }), events })

const idsOf = (items: readonly SpawnItem[]): string[] => items.map((item) => item.agentId)

describe('spawnDockOf', () => {
  it('keeps a running sub-agent docked with nothing landed', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 5, agentId: 'a' }),
    ]
    const dock = dockOf(events)
    expect(idsOf(dock.docked)).toEqual(['a'])
    expect(dock.landedIds.size).toBe(0)
  })

  it('keeps a sub-agent that ended during the latest turn docked', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 5, agentId: 'a' }),
      ended({ seq: 3, seconds: 7, agentId: 'a' }),
    ]
    const dock = dockOf(events)
    expect(idsOf(dock.docked)).toEqual(['a'])
    expect(dock.landedIds.size).toBe(0)
  })

  it('lands a sub-agent that ended during an earlier turn', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a' }),
      ended({ seq: 3, seconds: 8, agentId: 'a' }),
      turnEnded({ seq: 4, turnId: 't1', seconds: 10 }),
      turnStarted({ seq: 5, turnId: 't2', seconds: 20 }),
    ]
    const dock = dockOf(events)
    expect(dock.docked).toEqual([])
    expect([...dock.landedIds]).toEqual(['a'])
  })

  it('docks a sub-agent that ended while no turn was open and the next turn is the latest', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a' }),
      turnEnded({ seq: 3, turnId: 't1', seconds: 10 }),
      ended({ seq: 4, seconds: 15, agentId: 'a' }),
      turnStarted({ seq: 5, turnId: 't2', seconds: 20 }),
    ]
    const dock = dockOf(events)
    expect(idsOf(dock.docked)).toEqual(['a'])
    expect(dock.landedIds.size).toBe(0)
  })

  it('lands a sub-agent whose next turn is followed by a later one', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a' }),
      turnEnded({ seq: 3, turnId: 't1', seconds: 10 }),
      ended({ seq: 4, seconds: 15, agentId: 'a' }),
      turnStarted({ seq: 5, turnId: 't2', seconds: 20 }),
      turnEnded({ seq: 6, turnId: 't2', seconds: 30 }),
      turnStarted({ seq: 7, turnId: 't3', seconds: 40 }),
    ]
    const dock = dockOf(events)
    expect(dock.docked).toEqual([])
    expect([...dock.landedIds]).toEqual(['a'])
  })

  it('docks a sub-agent that ended while no turn was open when no next turn started yet', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a' }),
      turnEnded({ seq: 3, turnId: 't1', seconds: 10 }),
      ended({ seq: 4, seconds: 15, agentId: 'a' }),
    ]
    const dock = dockOf(events)
    expect(idsOf(dock.docked)).toEqual(['a'])
    expect(dock.landedIds.size).toBe(0)
  })

  it('excludes teammates from the dock and the landed set', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a' }),
      spawned({ seq: 3, seconds: 3, agentId: 'mate', agentType: 'teammate' }),
    ]
    const dock = dockOf(events)
    expect(idsOf(dock.docked)).toEqual(['a'])
    expect(dock.landedIds.size).toBe(0)
  })

  it('orders running oldest spawn first then ended newest ending first', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 5, agentId: 'a' }),
      spawned({ seq: 3, seconds: 2, agentId: 'b' }),
      spawned({ seq: 4, seconds: 1, agentId: 'c' }),
      ended({ seq: 5, seconds: 25, agentId: 'c' }),
      spawned({ seq: 6, seconds: 1, agentId: 'd' }),
      ended({ seq: 7, seconds: 18, agentId: 'd' }),
    ]
    const dock = dockOf(events)
    expect(idsOf(dock.docked)).toEqual(['b', 'a', 'c', 'd'])
  })
})

describe('spawnCapOf', () => {
  const members = ['r1', 'r2', 's1', 's2', 's3', 's4', 's5', 's6', 's7']
  const isRunning = (member: string): boolean => member.startsWith('r')

  it('keeps every running member and the first shown settled ones', () => {
    expect(spawnCapOf({ members, isRunning, shown: 5 })).toEqual({
      visible: ['r1', 'r2', 's1', 's2', 's3', 's4', 's5'],
      hidden: 2,
    })
  })

  it('hides nothing when the settled members fit', () => {
    expect(spawnCapOf({ members: ['r1', 's1'], isRunning, shown: 5 })).toEqual({
      visible: ['r1', 's1'],
      hidden: 0,
    })
  })

  it('shows the whole family when every member runs', () => {
    expect(spawnCapOf({ members: ['r1', 'r2'], isRunning, shown: 0 })).toEqual({
      visible: ['r1', 'r2'],
      hidden: 0,
    })
  })
})

describe('spawn cap constants', () => {
  it('caps model tiles and list rows at five', () => {
    expect(SPAWN_TILE_CAP).toBe(5)
    expect(SPAWN_LIST_CAP).toBe(5)
  })
})
