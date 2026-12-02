import { describe, expect, it } from 'bun:test'

import { EAgentStatus, recordEventSchema, type CallId, type Event } from '@dltech/atlas-core'

import {
  claimSpawn,
  spawnElapsedOf,
  spawnItemsOf,
  spawnRunning,
  spawnTitleOf,
  spanMsOf,
  withInserted,
} from '../spawns'
import { ECallState, type ToolCall } from '../tool-runs'

const AGENT = 'thr_child'

const envelope = (seq: number) => ({
  id: `evt_${seq}`,
  seq,
  threadId: 'thr_main',
  runId: 'run_1',
  depth: 0,
  at: `2026-10-22T10:00:${String(seq).padStart(2, '0')}.000Z`,
  epoch: 0,
  prevHash: '0'.repeat(64),
})

const eventOf = (seq: number, body: Record<string, unknown>): Event =>
  recordEventSchema.parse({ ...envelope(seq), ...body }) as Event

const spawned = (seq: number, agentId = AGENT) =>
  eventOf(seq, {
    type: 'agent-spawned',
    agentId,
    agentType: 'explore',
    intent: 'vault audit',
    mode: 'fresh',
  })

const ended = (seq: number, extra: Record<string, unknown> = {}) =>
  eventOf(seq, {
    type: 'agent-ended',
    agentId: AGENT,
    agentType: 'explore',
    intent: 'vault audit',
    status: EAgentStatus.Finished,
    prose: 'Found 3 issues',
    turns: 2,
    toolCalls: 5,
    ...extra,
  })

const reported = (seq: number, prose = 'Halfway there') =>
  eventOf(seq, {
    type: 'agent-reported',
    agentId: AGENT,
    agentType: 'explore',
    intent: 'vault audit',
    prose,
    kind: 'progress',
  })

const restarted = (seq: number, agentId = AGENT) =>
  eventOf(seq, {
    type: 'agent-restarted',
    agentId,
    agentType: 'explore',
    intent: 'vault audit',
    via: 'message',
  })

const callOf = (args: {
  name: string
  state: ECallState
  input?: unknown
  output?: unknown
}): ToolCall => ({
  callId: 'call_1' as CallId,
  name: args.name,
  input: args.input ?? {},
  output: args.output ?? {},
  modelText: '',
  state: args.state,
  note: null,
  at: '2026-10-22T10:00:02.000Z',
  settledAt: null,
  attachments: [],
})

const spawnCallOf = (state: ECallState, output: unknown = {}) =>
  callOf({
    name: 'agent_spawn',
    state,
    input: { agentType: 'explore', intent: 'vault audit', brief: 'Audit the vault' },
    output,
  })

describe('spawnItemsOf', () => {
  it('builds one running item for the first agent-spawned', () => {
    const items = spawnItemsOf({ events: [spawned(3), spawned(6)] })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      agentId: AGENT,
      agentType: 'explore',
      intent: 'vault audit',
      status: EAgentStatus.Running,
      at: '2026-10-22T10:00:03.000Z',
    })
  })

  it('takes status, result and the ending time from agent-ended', () => {
    const [item] = spawnItemsOf({ events: [spawned(3), ended(9)] })
    expect(item).toMatchObject({
      status: EAgentStatus.Finished,
      result: 'Found 3 issues',
      endedAt: '2026-10-22T10:00:09.000Z',
    })
  })

  it('shows a progress report as the result while the agent still runs', () => {
    const [item] = spawnItemsOf({ events: [spawned(3), reported(5)] })
    expect(item).toMatchObject({ status: EAgentStatus.Running, result: 'Halfway there' })
  })

  it('takes the ended prose over an earlier progress report', () => {
    const [item] = spawnItemsOf({ events: [spawned(3), reported(5), ended(9)] })
    expect(item).toMatchObject({ status: EAgentStatus.Finished, result: 'Found 3 issues' })
  })

  it('carries the failure cause as error text and no result', () => {
    const [item] = spawnItemsOf({
      events: [
        spawned(3),
        ended(5, { status: EAgentStatus.Failed, failureCause: 'boom', prose: '' }),
      ],
    })
    expect(item).toMatchObject({ status: EAgentStatus.Failed, errorText: 'boom' })
    expect(item).not.toHaveProperty('result')
    expect(item).not.toHaveProperty('files')
  })

  it('falls back to the prose and then to the default error text', () => {
    const prose = spawnItemsOf({
      events: [spawned(3), ended(5, { status: EAgentStatus.Failed, prose: 'stopped short' })],
    })
    expect(prose[0]?.errorText).toBe('stopped short')
    const blank = spawnItemsOf({
      events: [spawned(3), ended(5, { status: EAgentStatus.Failed, prose: '  ' })],
    })
    expect(blank[0]?.errorText).toBe('The sub-agent failed')
  })

  it('drops an ending that a later restart superseded', () => {
    const [item] = spawnItemsOf({ events: [spawned(3), ended(5), restarted(6)] })
    expect(item).toMatchObject({ status: EAgentStatus.Running })
    expect(item).not.toHaveProperty('endedAt')
  })

  it('carries the files the ending counted', () => {
    const filesChanged = { count: 7, added: 484, removed: 328 }
    const [item] = spawnItemsOf({ events: [spawned(3), ended(9, { filesChanged })] })
    expect(item).toMatchObject({ files: filesChanged })
  })

  it('keeps one item per agent when an agent restarted', () => {
    const items = spawnItemsOf({ events: [spawned(3), ended(5), restarted(6), ended(9)] })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ status: EAgentStatus.Finished })
  })
})

describe('claimSpawn', () => {
  const poolOf = () =>
    new Map(spawnItemsOf({ events: [spawned(3)] }).map((item) => [item.agentId, item]))

  it('matches the settled spawn call by its output agentId and attaches the brief', () => {
    const pool = poolOf()
    const claimed = claimSpawn({
      call: spawnCallOf(ECallState.Ok, { agentId: AGENT }),
      pool,
    })
    expect(claimed).toMatchObject({ agentId: AGENT, brief: 'Audit the vault' })
    expect(pool.size).toBe(0)
  })

  it('matches a pending call by its agent type and intent', () => {
    const pool = poolOf()
    expect(claimSpawn({ call: spawnCallOf(ECallState.Pending), pool })).toMatchObject({
      agentId: AGENT,
    })
  })

  it('refuses a settled call that carries no agent id', () => {
    const pool = poolOf()
    expect(claimSpawn({ call: spawnCallOf(ECallState.Ok), pool })).toBeUndefined()
    expect(pool.size).toBe(1)
  })

  it('leaves another tool call alone', () => {
    const pool = poolOf()
    expect(
      claimSpawn({ call: callOf({ name: 'bash', state: ECallState.Ok }), pool }),
    ).toBeUndefined()
    expect(pool.size).toBe(1)
  })
})

describe('withInserted', () => {
  it('orders the inserted items by their time', () => {
    const items = [
      { id: 'a', at: '2026-10-22T10:00:01.000Z' },
      { id: 'c', at: '2026-10-22T10:00:05.000Z' },
    ]
    const merged = withInserted({
      items,
      inserted: [{ id: 'b', at: '2026-10-22T10:00:03.000Z' }],
    })
    expect(merged.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })

  it('puts an item without a time last', () => {
    const merged = withInserted({
      items: [{ id: 'a', at: '2026-10-22T10:00:01.000Z' }],
      inserted: [{ id: 'none' }, { id: 'b', at: '2026-10-22T10:00:00.000Z' }],
    })
    expect(merged.map((item) => item.id)).toEqual(['b', 'a', 'none'])
  })
})

describe('spanMsOf', () => {
  const at = (hours: number, minutes: number, seconds = 0) =>
    new Date(2026, 9, 24, hours, minutes, seconds).toISOString()

  const base = {
    startedAt: at(10, 0),
    endedAt: at(10, 0, 30),
    now: Date.parse(at(10, 5)),
  }

  it('measures a finished span from start to end', () => {
    expect(spanMsOf({ ...base, running: false })).toBe(30_000)
  })

  it('measures a running span to now', () => {
    expect(spanMsOf({ ...base, running: true })).toBe(300_000)
  })

  it('is zero without a start or an end', () => {
    expect(spanMsOf({ ...base, startedAt: undefined, running: false })).toBe(0)
    expect(spanMsOf({ ...base, endedAt: undefined, running: false })).toBe(0)
  })
})

describe('the spawn card clock and title', () => {
  const item = () => spawnItemsOf({ events: [spawned(3), ended(8)] })[0]

  it('formats the ended span', () => {
    const spawn = item()
    if (spawn === undefined) throw new Error('expected a spawn')
    expect(spawnElapsedOf({ item: spawn, now: Date.parse('2026-10-22T10:00:20.000Z') })).toBe('5s')
  })

  it('reports a spawn as running until an ending lands', () => {
    const [running] = spawnItemsOf({ events: [spawned(3)] })
    if (running === undefined) throw new Error('expected a spawn')
    expect(spawnRunning(running)).toBe(true)
    const settled = item()
    if (settled === undefined) throw new Error('expected a spawn')
    expect(spawnRunning(settled)).toBe(false)
  })

  it('names the agent type and intent', () => {
    const spawn = item()
    if (spawn === undefined) throw new Error('expected a spawn')
    expect(spawnTitleOf({ item: spawn })).toBe('explore (vault audit)')
  })
})
