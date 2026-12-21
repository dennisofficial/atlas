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
import { ECallState, type ToolCall } from '@dltech/atlas-tool-view'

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

const eventOf = (args: { seq: number; body: Record<string, unknown> }): Event =>
  recordEventSchema.parse({ ...envelope(args.seq), ...args.body }) as Event

const spawned = (args: {
  seq: number
  agentId?: string
  group?: string
  model?: { ref: string; label: string }
}) =>
  eventOf({
    seq: args.seq,
    body: {
      type: 'agent-spawned',
      agentId: args.agentId ?? AGENT,
      agentType: 'explore',
      intent: 'vault audit',
      mode: 'fresh',
      ...(args.group === undefined ? {} : { group: args.group }),
      ...(args.model === undefined ? {} : { model: args.model }),
    },
  })

const ended = (args: { seq: number; extra?: Record<string, unknown> }) =>
  eventOf({
    seq: args.seq,
    body: {
      type: 'agent-ended',
      agentId: AGENT,
      agentType: 'explore',
      intent: 'vault audit',
      status: EAgentStatus.Finished,
      prose: 'Found 3 issues',
      turns: 2,
      toolCalls: 5,
      ...args.extra,
    },
  })

const reported = (args: { seq: number; prose?: string }) =>
  eventOf({
    seq: args.seq,
    body: {
      type: 'agent-reported',
      agentId: AGENT,
      agentType: 'explore',
      intent: 'vault audit',
      prose: args.prose ?? 'Halfway there',
      kind: 'progress',
    },
  })

const restarted = (args: { seq: number; agentId?: string }) =>
  eventOf({
    seq: args.seq,
    body: {
      type: 'agent-restarted',
      agentId: args.agentId ?? AGENT,
      agentType: 'explore',
      intent: 'vault audit',
      via: 'message',
    },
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

const spawnCallOf = (args: { state: ECallState; output?: unknown }) =>
  callOf({
    name: 'agent_spawn',
    state: args.state,
    input: { agentType: 'explore', intent: 'vault audit', brief: 'Audit the vault' },
    output: args.output ?? {},
  })

describe('spawnItemsOf', () => {
  it('builds one running item for the first agent-spawned', () => {
    const items = spawnItemsOf({ events: [spawned({ seq: 3 }), spawned({ seq: 6 })] })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      agentId: AGENT,
      agentType: 'explore',
      intent: 'vault audit',
      status: EAgentStatus.Running,
      at: '2026-10-22T10:00:03.000Z',
    })
  })

  it('carries the model the spawn recorded', () => {
    const model = { ref: 'anthropic/claude-sonnet-4-5', label: 'Claude Sonnet 4.5' }
    const [item] = spawnItemsOf({ events: [spawned({ seq: 3, model })] })
    expect(item).toMatchObject({ model })
  })

  it('omits the model a spawn did not record', () => {
    const [item] = spawnItemsOf({ events: [spawned({ seq: 3 })] })
    expect(item).not.toHaveProperty('model')
  })

  it('carries the spawn step the spawn recorded', () => {
    const [item] = spawnItemsOf({ events: [spawned({ seq: 3, group: 'step-1' })] })
    expect(item).toMatchObject({ group: 'step-1' })
  })

  it('shows a held ending as finished while its siblings still run', () => {
    const [item] = spawnItemsOf({
      events: [spawned({ seq: 3 }), ended({ seq: 9, extra: { held: true } })],
    })
    expect(item).toMatchObject({
      status: EAgentStatus.Finished,
      endedAt: '2026-10-22T10:00:09.000Z',
    })
  })

  it('takes status, result and the ending time from agent-ended', () => {
    const [item] = spawnItemsOf({ events: [spawned({ seq: 3 }), ended({ seq: 9 })] })
    expect(item).toMatchObject({
      status: EAgentStatus.Finished,
      result: 'Found 3 issues',
      endedAt: '2026-10-22T10:00:09.000Z',
    })
  })

  it('shows a progress report as the result while the agent still runs', () => {
    const [item] = spawnItemsOf({ events: [spawned({ seq: 3 }), reported({ seq: 5 })] })
    expect(item).toMatchObject({ status: EAgentStatus.Running, result: 'Halfway there' })
  })

  it('takes the ended prose over an earlier progress report', () => {
    const [item] = spawnItemsOf({
      events: [spawned({ seq: 3 }), reported({ seq: 5 }), ended({ seq: 9 })],
    })
    expect(item).toMatchObject({ status: EAgentStatus.Finished, result: 'Found 3 issues' })
  })

  it('carries the failure cause as error text and no result', () => {
    const [item] = spawnItemsOf({
      events: [
        spawned({ seq: 3 }),
        ended({ seq: 5, extra: { status: EAgentStatus.Failed, failureCause: 'boom', prose: '' } }),
      ],
    })
    expect(item).toMatchObject({ status: EAgentStatus.Failed, errorText: 'boom' })
    expect(item).not.toHaveProperty('result')
    expect(item).not.toHaveProperty('files')
  })

  it('falls back to the prose and then to the default error text', () => {
    const prose = spawnItemsOf({
      events: [
        spawned({ seq: 3 }),
        ended({ seq: 5, extra: { status: EAgentStatus.Failed, prose: 'stopped short' } }),
      ],
    })
    expect(prose[0]?.errorText).toBe('stopped short')
    const blank = spawnItemsOf({
      events: [
        spawned({ seq: 3 }),
        ended({ seq: 5, extra: { status: EAgentStatus.Failed, prose: '  ' } }),
      ],
    })
    expect(blank[0]?.errorText).toBe('The sub-agent failed')
  })

  it('drops an ending that a later restart superseded', () => {
    const [item] = spawnItemsOf({
      events: [spawned({ seq: 3 }), ended({ seq: 5 }), restarted({ seq: 6 })],
    })
    expect(item).toMatchObject({ status: EAgentStatus.Running })
    expect(item).not.toHaveProperty('endedAt')
  })

  it('carries the files the ending counted', () => {
    const filesChanged = { count: 7, added: 484, removed: 328 }
    const [item] = spawnItemsOf({
      events: [spawned({ seq: 3 }), ended({ seq: 9, extra: { filesChanged } })],
    })
    expect(item).toMatchObject({ files: filesChanged })
  })

  it('reads an ending the lifecycle holds but the visible events do not', () => {
    const [item] = spawnItemsOf({ events: [spawned({ seq: 3 })], lifecycle: [ended({ seq: 9 })] })
    expect(item).toMatchObject({
      status: EAgentStatus.Finished,
      result: 'Found 3 issues',
      endedAt: '2026-10-22T10:00:09.000Z',
    })
    if (item === undefined) throw new Error('expected a spawn')
    expect(spawnElapsedOf({ item, now: Date.parse('2026-10-22T12:00:00.000Z') })).toBe('6s')
  })

  it('reads a progress report and a restart from the lifecycle', () => {
    const [reportedOnly] = spawnItemsOf({
      events: [spawned({ seq: 3 })],
      lifecycle: [reported({ seq: 5 })],
    })
    expect(reportedOnly).toMatchObject({ status: EAgentStatus.Running, result: 'Halfway there' })
    const [restartedLater] = spawnItemsOf({
      events: [spawned({ seq: 3 })],
      lifecycle: [ended({ seq: 5 }), restarted({ seq: 6 })],
    })
    expect(restartedLater).toMatchObject({ status: EAgentStatus.Running })
    expect(restartedLater).not.toHaveProperty('endedAt')
  })

  it('builds no item for a spawn only the lifecycle holds', () => {
    const items = spawnItemsOf({ events: [], lifecycle: [spawned({ seq: 3 }), ended({ seq: 9 })] })
    expect(items).toEqual([])
  })

  it('keeps one item per agent when an agent restarted', () => {
    const items = spawnItemsOf({
      events: [spawned({ seq: 3 }), ended({ seq: 5 }), restarted({ seq: 6 }), ended({ seq: 9 })],
    })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ status: EAgentStatus.Finished })
  })
})

describe('claimSpawn', () => {
  const poolOf = () =>
    new Map(spawnItemsOf({ events: [spawned({ seq: 3 })] }).map((item) => [item.agentId, item]))

  it('matches the settled spawn call by its output agentId and attaches the brief', () => {
    const pool = poolOf()
    const claimed = claimSpawn({
      call: spawnCallOf({ state: ECallState.Ok, output: { agentId: AGENT } }),
      pool,
    })
    expect(claimed).toMatchObject({ agentId: AGENT, brief: 'Audit the vault' })
    expect(pool.size).toBe(0)
  })

  it('matches a pending call by its agent type and intent', () => {
    const pool = poolOf()
    expect(claimSpawn({ call: spawnCallOf({ state: ECallState.Pending }), pool })).toMatchObject({
      agentId: AGENT,
    })
  })

  it('refuses a settled call that carries no agent id', () => {
    const pool = poolOf()
    expect(claimSpawn({ call: spawnCallOf({ state: ECallState.Ok }), pool })).toBeUndefined()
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
  const at = (args: { hours: number; minutes: number; seconds?: number }) =>
    new Date(2026, 9, 24, args.hours, args.minutes, args.seconds ?? 0).toISOString()

  const base = {
    startedAt: at({ hours: 10, minutes: 0 }),
    endedAt: at({ hours: 10, minutes: 0, seconds: 30 }),
    now: Date.parse(at({ hours: 10, minutes: 5 })),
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
  const item = () => spawnItemsOf({ events: [spawned({ seq: 3 }), ended({ seq: 8 })] })[0]

  it('formats the ended span', () => {
    const spawn = item()
    if (spawn === undefined) throw new Error('expected a spawn')
    expect(spawnElapsedOf({ item: spawn, now: Date.parse('2026-10-22T10:00:20.000Z') })).toBe('5s')
  })

  it('reports a spawn as running until an ending lands', () => {
    const [running] = spawnItemsOf({ events: [spawned({ seq: 3 })] })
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
