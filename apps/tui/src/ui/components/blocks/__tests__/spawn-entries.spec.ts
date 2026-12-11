import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'
import {
  EAuthor,
  ECallState,
  EEntryKind,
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

const callOf = (args: { callId: string; name: string; output?: unknown }): ToolCall => ({
  callId: args.callId as ToolCall['callId'],
  name: args.name,
  input: {},
  output: args.output ?? {},
  modelText: '',
  state: ECallState.Ok,
  note: null,
  at: '2026-10-22T10:00:00.000Z',
  settledAt: '2026-10-22T10:00:01.000Z',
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
      ESpawnDisplayKind.Spawn,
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
      ESpawnDisplayKind.Spawn,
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

  it('groups consecutive landed rows', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [endedEntryOf({ agentId: 'thr_a' }), endedEntryOf({ agentId: 'thr_b' })],
      spawns: [
        spawnItemOf({ agentId: 'thr_a', status: EAgentStatus.Finished }),
        spawnItemOf({ agentId: 'thr_b', status: EAgentStatus.Finished }),
      ],
      landedIds: new Set(['thr_a', 'thr_b']),
    })
    expect(displays.map((display) => display.kind)).toEqual([ESpawnDisplayKind.Group])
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
      ESpawnDisplayKind.Spawn,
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
      ESpawnDisplayKind.Spawn,
    ])
    const spawns = displays.filter(
      (display) => display.kind === ESpawnDisplayKind.Spawn && display.item.agentId === 'thr_a',
    )
    expect(spawns).toHaveLength(1)
  })

  it('inserts a landed agent without an ending at its endedAt among turn ends', () => {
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
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Spawn,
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
      ESpawnDisplayKind.Spawn,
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

  it('adds no dock when nothing is docked', () => {
    const displays = spawnDisplayEntriesOf({ entries: [saidEntryOf('a1')], spawns: [], docked: [] })
    expect(displays.map((display) => display.kind)).toEqual([ESpawnDisplayKind.Entry])
  })
})
