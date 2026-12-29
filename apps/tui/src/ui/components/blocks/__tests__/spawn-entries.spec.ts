import { describe, expect, it } from 'bun:test'

import {
  EAgentRestart,
  EAgentStatus,
  ENoticeStage,
  recordEventSchema,
  type RecordEvent,
} from '@dltech/atlas-core'
import {
  EAuthor,
  ECallState,
  ECardMemberKind,
  EEntryKind,
  spawnDockOf,
  type AgentEndedEntry,
  type AgentReportedEntry,
  type SpawnItem,
  type ToolCall,
  type ToolsRanEntry,
  type TranscriptEntry,
  type TurnEndedEntry,
} from '@dltech/atlas-client/transcript'

import { DOCK_KEY, ESpawnDisplayKind, spawnDisplayEntriesOf } from '../spawn-entries'

const spawnItemOf = (extra: Partial<SpawnItem> = {}): SpawnItem => ({
  id: 'evt_1',
  agentId: 'thr_child',
  agentType: 'builder',
  intent: 'Move jobs',
  status: EAgentStatus.Running,
  at: '2026-10-22T10:00:00.000Z',
  ...extra,
})

const callOf = (args: {
  callId: string
  name: string
  output?: unknown
  at?: string
  settledAt?: string
}): ToolCall => ({
  callId: args.callId as ToolCall['callId'],
  name: args.name,
  input: {},
  output: args.output ?? {},
  modelText: '',
  state: ECallState.Ok,
  note: null,
  at: args.at ?? '2026-10-22T10:00:00.000Z',
  settledAt: args.settledAt ?? '2026-10-22T10:00:01.000Z',
  attachments: [],
})

const spawnCallOf = (agentId: string): ToolCall =>
  callOf({ callId: `call-${agentId}`, name: 'agent_spawn', output: { agentId } })

const toolsEntryOf = (calls: readonly ToolCall[]): ToolsRanEntry => ({
  kind: EEntryKind.ToolsRan,
  author: EAuthor.Model,
  key: 'tools-1',
  text: '',
  streaming: false,
  interrupted: false,
  run: { key: 'tools-1', openedBy: calls[0]?.callId ?? ('call-0' as ToolCall['callId']), calls },
})

const endedEntryOf = (args: { agentId: string; key?: string }): AgentEndedEntry => ({
  kind: EEntryKind.AgentEnded,
  author: EAuthor.Model,
  key: args.key ?? `ended-${args.agentId}`,
  text: `${args.agentId} finished`,
  caption: '',
  agentId: args.agentId,
  agentType: 'builder',
  report: 'done',
  attachments: [],
  failed: false,
})

const reportedEntryOf = (args: { agentId: string; key?: string }): AgentReportedEntry => ({
  kind: EEntryKind.AgentReported,
  author: EAuthor.Model,
  key: args.key ?? `reported-${args.agentId}`,
  text: `${args.agentId} reported`,
  caption: '',
  agentId: args.agentId,
  agentType: 'builder',
  report: 'a note',
  attachments: [],
})

const saidEntryOf = (key: string): TranscriptEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key,
  text: 'hi',
  streaming: false,
  interrupted: false,
  muted: false,
})

const turnEndedEntryOf = (args: { key: string; endedAt: string }): TurnEndedEntry => ({
  kind: EEntryKind.TurnEnded,
  author: EAuthor.Model,
  key: args.key,
  text: '',
  durationMs: 1000,
  outputTokens: 10,
  endedAt: args.endedAt,
  interrupted: false,
})

const AT = '2026-10-22T10:00:00.000Z'

let eventSeq = 0

const recordOf = (body: Record<string, unknown>): RecordEvent => {
  eventSeq += 1
  return recordEventSchema.parse({
    id: `evt_${eventSeq}`,
    seq: eventSeq,
    threadId: 'thr_main',
    runId: 'run_1',
    depth: 0,
    at: AT,
    epoch: 0,
    prevHash: '0'.repeat(64),
    ...body,
  }) as RecordEvent
}

const spawnedEventOf = (agentId: string, group?: string): RecordEvent =>
  recordOf({
    type: 'agent-spawned',
    agentId,
    agentType: 'builder',
    intent: 'Move jobs',
    mode: 'fresh',
    ...(group === undefined ? {} : { group }),
  })

const endingEventOf = (args: {
  agentId: string
  at: string
  prose: string
  notice?: { id: string; stage: ENoticeStage }
  relayed?: boolean
  held?: boolean
}): RecordEvent =>
  recordOf({
    type: 'agent-ended',
    agentId: args.agentId,
    agentType: 'builder',
    intent: 'Move jobs',
    status: EAgentStatus.Finished,
    prose: args.prose,
    turns: 1,
    toolCalls: 1,
    at: args.at,
    ...(args.notice === undefined ? {} : { notice: args.notice }),
    ...(args.relayed === undefined ? {} : { relayed: args.relayed }),
    ...(args.held === true ? { held: true } : {}),
  })

const restartedEventOf = (args: { agentId: string; at: string }): RecordEvent =>
  recordOf({
    type: 'agent-restarted',
    agentId: args.agentId,
    agentType: 'builder',
    intent: 'Move jobs',
    via: EAgentRestart.Message,
    at: args.at,
  })

describe('spawnDisplayEntriesOf placement', () => {
  it('leaves an agent_spawn tool call in the run as an ordinary entry', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [toolsEntryOf([spawnCallOf('thr_a')])],
      spawns: [spawnItemOf({ agentId: 'thr_a' })],
    })
    expect(displays.map((display) => display.kind)).toEqual([ESpawnDisplayKind.Entry])
    const first = displays[0]
    expect(first?.kind === ESpawnDisplayKind.Entry && first.entry.kind).toBe(EEntryKind.ToolsRan)
  })

  it('replaces a landed ending with its settled spawn row in place', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [saidEntryOf('a1'), endedEntryOf({ agentId: 'thr_a' })],
      spawns: [spawnItemOf({ agentId: 'thr_a', status: EAgentStatus.Finished })],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Group,
    ])
  })

  it('keeps a progress report while landing the ending of the same agent', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [
        reportedEntryOf({ agentId: 'thr_a' }),
        saidEntryOf('reply'),
        endedEntryOf({ agentId: 'thr_a' }),
      ],
      spawns: [spawnItemOf({ agentId: 'thr_a', status: EAgentStatus.Finished })],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Group,
    ])
    const first = displays[0]
    expect(first?.kind === ESpawnDisplayKind.Entry && first.entry.key).toBe('reported-thr_a')
  })

  it('keeps a mid-run report from a still-running agent', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [reportedEntryOf({ agentId: 'thr_a' })],
      spawns: [spawnItemOf({ agentId: 'thr_a' })],
      landedIds: new Set<string>(),
    })
    expect(displays.map((display) => display.kind)).toEqual([ESpawnDisplayKind.Entry])
  })

  it('lands every ended fleet member as one card', () => {
    const spawns = [
      spawnItemOf({
        agentId: 'thr_a',
        status: EAgentStatus.Finished,
        endedAt: '2026-10-22T10:00:05.000Z',
        group: 'step-1',
      }),
      spawnItemOf({
        agentId: 'thr_b',
        status: EAgentStatus.Finished,
        endedAt: '2026-10-22T10:00:09.000Z',
        group: 'step-1',
      }),
    ]
    const dock = spawnDockOf({ items: spawns })
    const displays = spawnDisplayEntriesOf({
      entries: [
        reportedEntryOf({ agentId: 'thr_c' }),
        endedEntryOf({ agentId: 'thr_a' }),
        endedEntryOf({ agentId: 'thr_b' }),
      ],
      spawns,
      docked: dock.docked,
      landedIds: dock.landedIds,
    })

    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Group,
    ])
    expect(displays[1]?.kind === ESpawnDisplayKind.Group && displays[1].members.length).toBe(2)
  })

  it('groups consecutive landed rows of one spawn step', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [endedEntryOf({ agentId: 'thr_a' }), endedEntryOf({ agentId: 'thr_b' })],
      spawns: [
        spawnItemOf({ agentId: 'thr_a', status: EAgentStatus.Finished, group: 'step-1' }),
        spawnItemOf({ agentId: 'thr_b', status: EAgentStatus.Finished, group: 'step-1' }),
      ],
      landedIds: new Set(['thr_a', 'thr_b']),
    })
    expect(displays.map((display) => display.kind)).toEqual([ESpawnDisplayKind.Group])
  })

  it('groups consecutive landed rows of different spawn steps', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [endedEntryOf({ agentId: 'thr_a' }), endedEntryOf({ agentId: 'thr_b' })],
      spawns: [
        spawnItemOf({ agentId: 'thr_a', status: EAgentStatus.Finished, group: 'step-1' }),
        spawnItemOf({ agentId: 'thr_b', status: EAgentStatus.Finished, group: 'step-2' }),
      ],
      landedIds: new Set(['thr_a', 'thr_b']),
    })
    expect(displays.map((display) => display.key)).toEqual(['spawn-group:thr_a'])
    expect(displays[0]?.kind === ESpawnDisplayKind.Group && displays[0].members.length).toBe(2)
  })

  it('keeps a held fleet member card at its own ending, not at its later sibling ending', () => {
    const spawnA = spawnedEventOf('thr_a', 'step-1')
    const spawnB = spawnedEventOf('thr_b', 'step-1')
    const endA = endingEventOf({
      agentId: 'thr_a',
      at: '2026-10-22T10:00:05.000Z',
      prose: 'a is done',
      held: true,
    })
    const endB = endingEventOf({
      agentId: 'thr_b',
      at: '2026-10-22T10:00:09.000Z',
      prose: 'b is done',
    })

    const displays = spawnDisplayEntriesOf({
      entries: [
        saidEntryOf('reply-1'),
        endedEntryOf({ agentId: 'thr_a', key: endA.id }),
        saidEntryOf('reply-2'),
        endedEntryOf({ agentId: 'thr_b', key: endB.id }),
      ],
      spawns: [
        spawnItemOf({
          agentId: 'thr_a',
          status: EAgentStatus.Finished,
          endedAt: '2026-10-22T10:00:05.000Z',
          group: 'step-1',
        }),
        spawnItemOf({
          agentId: 'thr_b',
          status: EAgentStatus.Finished,
          endedAt: '2026-10-22T10:00:09.000Z',
          group: 'step-1',
        }),
      ],
      landedIds: new Set(['thr_a', 'thr_b']),
      events: [spawnA, spawnB, endA, endB],
    })

    expect(displays.map((display) => display.key)).toEqual([
      'reply-1',
      'spawn-group:thr_a',
      'reply-2',
      'spawn-group:thr_b',
    ])
    const held = displays[1]
    const members = held?.kind === ESpawnDisplayKind.Group ? held.members : []
    expect(
      members.flatMap((member) =>
        member.kind === ECardMemberKind.Agent ? [member.item.agentId] : [],
      ),
    ).toEqual(['thr_a'])
  })

  it('lands an ending in the latest turn at its notice, ahead of the reply', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [endedEntryOf({ agentId: 'thr_a' }), saidEntryOf('reply')],
      spawns: [
        spawnItemOf({
          agentId: 'thr_a',
          status: EAgentStatus.Finished,
          endedAt: '2026-10-22T10:05:00.000Z',
        }),
      ],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Group,
      ESpawnDisplayKind.Entry,
    ])
  })

  it('agents in the dock: a docked ending is not duplicated in the log', () => {
    const finished = spawnItemOf({
      agentId: 'thr_a',
      status: EAgentStatus.Finished,
      endedAt: '2026-10-22T10:05:00.000Z',
    })
    const displays = spawnDisplayEntriesOf({
      entries: [saidEntryOf('a1'), endedEntryOf({ agentId: 'thr_a' })],
      spawns: [finished],
      docked: [finished],
      landedIds: new Set<string>(),
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Group,
    ])
    expect(displays.at(-1)?.key).toBe(DOCK_KEY)
  })

  it('renders a landed agent with no ending entry exactly once', () => {
    const finished = spawnItemOf({
      agentId: 'thr_a',
      status: EAgentStatus.Finished,
      endedAt: '2026-10-22T10:05:00.000Z',
    })
    const displays = spawnDisplayEntriesOf({
      entries: [saidEntryOf('a1'), saidEntryOf('a2')],
      spawns: [finished],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Group,
    ])
    const spawns = displays.filter(
      (display) =>
        display.kind === ESpawnDisplayKind.Group &&
        display.members.some(
          (member) => member.kind === ECardMemberKind.Agent && member.item.agentId === 'thr_a',
        ),
    )
    expect(spawns).toHaveLength(1)
  })

  it('inserts a landed agent that ended between turns before the next turn’s content', () => {
    const finished = spawnItemOf({
      agentId: 'thr_a',
      status: EAgentStatus.Finished,
      endedAt: '2026-10-22T10:02:00.000Z',
    })
    const displays = spawnDisplayEntriesOf({
      entries: [
        saidEntryOf('a1'),
        turnEndedEntryOf({ key: 'te-1', endedAt: '2026-10-22T10:01:00.000Z' }),
        saidEntryOf('a2'),
        turnEndedEntryOf({ key: 'te-2', endedAt: '2026-10-22T10:05:00.000Z' }),
      ],
      spawns: [finished],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Group,
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Entry,
    ])
  })

  it('inserts a landed agent without an ending ahead of a tool call that ran after it', () => {
    const finished = spawnItemOf({
      agentId: 'thr_a',
      status: EAgentStatus.Finished,
      endedAt: '2026-10-22T10:02:00.000Z',
    })
    const displays = spawnDisplayEntriesOf({
      entries: [
        turnEndedEntryOf({ key: 'te-1', endedAt: '2026-10-22T10:01:00.000Z' }),
        toolsEntryOf([
          callOf({ callId: 'call-late', name: 'read_file', at: '2026-10-22T10:03:00.000Z' }),
        ]),
      ],
      spawns: [finished],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Group,
      ESpawnDisplayKind.Entry,
    ])
  })

  it('render a single running spawn in the dock as a plain row, last', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [saidEntryOf('a1')],
      spawns: [spawnItemOf({ agentId: 'thr_a' })],
      docked: [spawnItemOf({ agentId: 'thr_a' })],
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Group,
    ])
    expect(displays.at(-1)?.key).toBe(DOCK_KEY)
  })

  it('renders two or more docked spawns as a group, last', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [saidEntryOf('a1')],
      spawns: [spawnItemOf({ agentId: 'thr_a' }), spawnItemOf({ agentId: 'thr_b' })],
      docked: [spawnItemOf({ agentId: 'thr_a' }), spawnItemOf({ agentId: 'thr_b' })],
    })
    const last = displays.at(-1)
    expect(last?.kind).toBe(ESpawnDisplayKind.Group)
    expect(last?.key).toBe(DOCK_KEY)
  })

  it('absorbs the last ending of a restarted agent and keeps the earlier ending’s row', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [
        endedEntryOf({ agentId: 'thr_a', key: 'first-ending' }),
        saidEntryOf('between lives'),
        endedEntryOf({ agentId: 'thr_a', key: 'second-ending' }),
      ],
      spawns: [
        spawnItemOf({
          agentId: 'thr_a',
          status: EAgentStatus.Finished,
          endedAt: '2026-10-22T10:05:00.000Z',
        }),
      ],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Group,
    ])
    expect(displays[0]?.key).toBe('first-ending')
  })

  it('lands a restarted agent once at its current ending and keeps the earlier ending’s row', () => {
    const spawned = spawnedEventOf('thr_a')
    const firstArrival = endingEventOf({
      agentId: 'thr_a',
      at: '2026-10-22T10:01:00.000Z',
      prose: 'first life',
      notice: { id: 'n1', stage: ENoticeStage.Arrived },
    })
    const firstDelivery = endingEventOf({
      agentId: 'thr_a',
      at: '2026-10-22T10:01:00.000Z',
      prose: 'first life',
      notice: { id: 'n1', stage: ENoticeStage.Delivered },
    })
    const restarted = restartedEventOf({ agentId: 'thr_a', at: '2026-10-22T10:02:00.000Z' })
    const secondArrival = endingEventOf({
      agentId: 'thr_a',
      at: '2026-10-22T10:05:00.000Z',
      prose: 'second life',
      notice: { id: 'n2', stage: ENoticeStage.Arrived },
    })
    const secondDelivery = endingEventOf({
      agentId: 'thr_a',
      at: '2026-10-22T10:05:00.000Z',
      prose: 'second life',
      notice: { id: 'n2', stage: ENoticeStage.Delivered },
    })
    const displays = spawnDisplayEntriesOf({
      entries: [
        endedEntryOf({ agentId: 'thr_a', key: firstDelivery.id }),
        saidEntryOf('between lives'),
        endedEntryOf({ agentId: 'thr_a', key: secondDelivery.id }),
      ],
      spawns: [
        spawnItemOf({
          agentId: 'thr_a',
          status: EAgentStatus.Finished,
          endedAt: '2026-10-22T10:05:00.000Z',
        }),
      ],
      events: [spawned, firstArrival, firstDelivery, restarted, secondArrival, secondDelivery],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Group,
    ])
    expect(displays[0]?.key).toBe(firstDelivery.id)
    expect(displays[2]?.key).toBe('spawn-group:thr_a')
  })

  it('absorbs a delivery copy of the current ending instead of rendering a second row', () => {
    const spawned = spawnedEventOf('thr_a')
    const arrival = endingEventOf({
      agentId: 'thr_a',
      at: '2026-10-22T10:01:00.000Z',
      prose: 'done',
      notice: { id: 'n1', stage: ENoticeStage.Arrived },
    })
    const delivery = endingEventOf({
      agentId: 'thr_a',
      at: '2026-10-22T10:01:00.000Z',
      prose: 'done',
      notice: { id: 'n1', stage: ENoticeStage.Delivered },
    })
    const displays = spawnDisplayEntriesOf({
      entries: [
        endedEntryOf({ agentId: 'thr_a', key: arrival.id }),
        endedEntryOf({ agentId: 'thr_a', key: delivery.id }),
      ],
      spawns: [
        spawnItemOf({
          agentId: 'thr_a',
          status: EAgentStatus.Finished,
          endedAt: '2026-10-22T10:01:00.000Z',
        }),
      ],
      events: [spawned, arrival, delivery],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([ESpawnDisplayKind.Group])
  })

  it('keeps an earlier ending’s row when the current ending is never rendered', () => {
    const spawned = spawnedEventOf('thr_a')
    const firstDelivery = endingEventOf({
      agentId: 'thr_a',
      at: '2026-10-22T10:01:00.000Z',
      prose: 'first life',
      notice: { id: 'n1', stage: ENoticeStage.Delivered },
    })
    const quiet = endingEventOf({
      agentId: 'thr_a',
      at: '2026-10-22T10:05:00.000Z',
      prose: 'second life',
      relayed: false,
    })
    const displays = spawnDisplayEntriesOf({
      entries: [endedEntryOf({ agentId: 'thr_a', key: firstDelivery.id })],
      spawns: [
        spawnItemOf({
          agentId: 'thr_a',
          status: EAgentStatus.Stopped,
          endedAt: '2026-10-22T10:05:00.000Z',
        }),
      ],
      events: [spawned, firstDelivery, quiet],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Group,
    ])
    expect(displays[0]?.key).toBe(firstDelivery.id)
  })

  it('adds no dock when nothing is docked', () => {
    const displays = spawnDisplayEntriesOf({ entries: [saidEntryOf('a1')], spawns: [], docked: [] })
    expect(displays.map((display) => display.kind)).toEqual([ESpawnDisplayKind.Entry])
  })
})
