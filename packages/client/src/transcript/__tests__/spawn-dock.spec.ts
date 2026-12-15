import { describe, expect, it } from 'bun:test'

import { EAgentStatus, recordEventSchema, type Event, type RecordEvent } from '@dltech/atlas-core'

import { spawnItemsOf, type SpawnItem } from '../spawns'
import { SPAWN_LIST_CAP, SPAWN_TILE_CAP, spawnCapOf, spawnDockOf } from '../spawn-dock'

const HASH = '0'.repeat(64)

const at = (seconds: number): string => `2026-10-22T10:00:${String(seconds).padStart(2, '0')}.000Z`

const eventOf = (args: {
  seq: number
  at: string
  body: Record<string, unknown>
  depth?: number
}): RecordEvent =>
  recordEventSchema.parse({
    id: `evt_${args.seq}`,
    seq: args.seq,
    threadId: 'thr_main',
    runId: 'run_1',
    depth: args.depth ?? 0,
    at: args.at,
    epoch: 0,
    prevHash: HASH,
    ...args.body,
  }) as RecordEvent

const turnStarted = (args: {
  seq: number
  turnId: string
  seconds: number
  depth?: number
}): RecordEvent =>
  eventOf({
    seq: args.seq,
    at: at(args.seconds),
    depth: args.depth ?? 0,
    body: { type: 'turn-started', turnId: args.turnId, cause: 'input' },
  })

const turnEnded = (args: {
  seq: number
  turnId: string
  seconds: number
  depth?: number
}): RecordEvent =>
  eventOf({
    seq: args.seq,
    at: at(args.seconds),
    depth: args.depth ?? 0,
    body: { type: 'turn-ended', turnId: args.turnId, outcome: 'completed', by: 'agent' },
  })

const restarted = (args: { seq: number; seconds: number; agentId: string }): RecordEvent =>
  eventOf({
    seq: args.seq,
    at: at(args.seconds),
    body: {
      type: 'agent-restarted',
      agentId: args.agentId,
      agentType: 'explore',
      intent: 'vault audit',
      via: 'message',
    },
  })

const spawned = (args: {
  seq: number
  seconds: number
  agentId: string
  agentType?: string
  group?: string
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
      ...(args.group === undefined ? {} : { group: args.group }),
    },
  })

const ended = (args: {
  seq: number
  seconds: number
  agentId: string
  held?: boolean
}): RecordEvent =>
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
      ...(args.held === true ? { held: true } : {}),
    },
  })

const deliveredEnded = (args: { seq: number; seconds: number; agentId: string }): RecordEvent =>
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
      notice: { id: 'notice-1', stage: 'delivered' },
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

  it('lands a sub-agent that ended during the latest turn', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 5, agentId: 'a' }),
      ended({ seq: 3, seconds: 7, agentId: 'a' }),
    ]
    const dock = dockOf(events)
    expect(dock.docked).toEqual([])
    expect([...dock.landedIds]).toEqual(['a'])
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

  it('lands a sub-agent that ended while no turn was open once its notice turn starts', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a' }),
      turnEnded({ seq: 3, turnId: 't1', seconds: 10 }),
      ended({ seq: 4, seconds: 15, agentId: 'a' }),
      turnStarted({ seq: 5, turnId: 't2', seconds: 20 }),
    ]
    const dock = dockOf(events)
    expect(dock.docked).toEqual([])
    expect([...dock.landedIds]).toEqual(['a'])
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
      spawned({ seq: 5, seconds: 1, agentId: 'd' }),
      turnEnded({ seq: 6, turnId: 't1', seconds: 10 }),
      ended({ seq: 7, seconds: 25, agentId: 'c' }),
      ended({ seq: 8, seconds: 18, agentId: 'd' }),
    ]
    const dock = dockOf(events)
    expect(idsOf(dock.docked)).toEqual(['b', 'a', 'c', 'd'])
  })

  it('lands an ending that shares its instant with the turn it closed', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 5, agentId: 'a' }),
      turnEnded({ seq: 3, turnId: 't1', seconds: 10 }),
      ended({ seq: 4, seconds: 10, agentId: 'a' }),
      turnStarted({ seq: 5, turnId: 't2', seconds: 20 }),
    ]
    const dock = dockOf(events)
    expect(dock.docked).toEqual([])
    expect([...dock.landedIds]).toEqual(['a'])
  })

  it('ignores turns recorded on another depth when it places a main-thread ending', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a' }),
      turnEnded({ seq: 3, turnId: 't1', seconds: 5 }),
      ended({ seq: 4, seconds: 6, agentId: 'a' }),
      turnStarted({ seq: 5, turnId: 'n1', seconds: 12, depth: 1 }),
      turnEnded({ seq: 6, turnId: 'n1', seconds: 13, depth: 1 }),
    ]
    const dock = dockOf(events)
    expect(idsOf(dock.docked)).toEqual(['a'])
    expect(dock.landedIds.size).toBe(0)
  })

  it('docks a restarted agent that outlived the turn it ended in', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a' }),
      ended({ seq: 3, seconds: 5, agentId: 'a' }),
      turnEnded({ seq: 4, turnId: 't1', seconds: 10 }),
      turnStarted({ seq: 5, turnId: 't2', seconds: 20 }),
      restarted({ seq: 6, seconds: 22, agentId: 'a' }),
    ]
    const dock = dockOf(events)
    expect(idsOf(dock.docked)).toEqual(['a'])
    expect(dock.landedIds.size).toBe(0)
  })

  it('keeps the landing of an earlier ending when a delivery copy arrives in a later turn', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a' }),
      ended({ seq: 3, seconds: 8, agentId: 'a' }),
      turnEnded({ seq: 4, turnId: 't1', seconds: 10 }),
      turnStarted({ seq: 5, turnId: 't2', seconds: 20 }),
      deliveredEnded({ seq: 6, seconds: 22, agentId: 'a' }),
    ]
    const dock = dockOf(events)
    expect(dock.docked).toEqual([])
    expect([...dock.landedIds]).toEqual(['a'])
  })

  it('lands a finished member while its running sibling stays docked', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a' }),
      spawned({ seq: 3, seconds: 3, agentId: 'b' }),
      ended({ seq: 4, seconds: 8, agentId: 'a' }),
    ]
    const dock = dockOf(events)
    expect(idsOf(dock.docked)).toEqual(['b'])
    expect([...dock.landedIds]).toEqual(['a'])
  })

  it('lands a held ending at its fleet release', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a', group: 'g1' }),
      spawned({ seq: 3, seconds: 3, agentId: 'b', group: 'g1' }),
      ended({ seq: 4, seconds: 8, agentId: 'a', held: true }),
      turnEnded({ seq: 5, turnId: 't1', seconds: 10 }),
      turnStarted({ seq: 6, turnId: 't2', seconds: 20 }),
      ended({ seq: 7, seconds: 30, agentId: 'b' }),
    ]
    const dock = dockOf(events)
    expect(dock.docked).toEqual([])
    expect([...dock.landedIds].sort()).toEqual(['a', 'b'])
  })

  it('docks a held ending as finished before its release', () => {
    const events = [
      turnStarted({ seq: 1, turnId: 't1', seconds: 0 }),
      spawned({ seq: 2, seconds: 2, agentId: 'a', group: 'g1' }),
      spawned({ seq: 3, seconds: 3, agentId: 'b', group: 'g1' }),
      ended({ seq: 4, seconds: 8, agentId: 'a', held: true }),
      turnEnded({ seq: 5, turnId: 't1', seconds: 10 }),
      turnStarted({ seq: 6, turnId: 't2', seconds: 20 }),
    ]
    const dock = dockOf(events)
    expect(idsOf(dock.docked)).toEqual(['b', 'a'])
    expect(dock.docked[1]?.status).toBe(EAgentStatus.Finished)
    expect(dock.landedIds.size).toBe(0)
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
