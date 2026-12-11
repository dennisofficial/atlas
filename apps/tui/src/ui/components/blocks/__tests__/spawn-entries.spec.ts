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

const endedEntryOf = (agentId: string, key = `ended-${agentId}`): AgentEndedEntry => ({
  kind: EEntryKind.AgentEnded,
  author: EAuthor.Model,
  key,
  text: `${agentId} finished`,
  caption: '',
  agentId,
  agentType: 'builder',
  report: 'done',
  attachments: [],
  failed: false,
})

const reportedEntryOf = (agentId: string, key = `reported-${agentId}`): AgentReportedEntry => ({
  kind: EEntryKind.AgentReported,
  author: EAuthor.Model,
  key,
  text: `${agentId} reported`,
  caption: '',
  agentId,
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
      entries: [saidEntryOf('a1'), endedEntryOf('thr_a')],
      spawns: [spawnItemOf({ agentId: 'thr_a', status: EAgentStatus.Finished })],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Spawn,
    ])
  })

  it('absorbs the ending and its report into one spawn row', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [endedEntryOf('thr_a'), reportedEntryOf('thr_a')],
      spawns: [spawnItemOf({ agentId: 'thr_a', status: EAgentStatus.Finished })],
      landedIds: new Set(['thr_a']),
    })
    expect(displays.map((display) => display.kind)).toEqual([ESpawnDisplayKind.Spawn])
  })

  it('keeps a mid-run report from a still-running agent', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [reportedEntryOf('thr_a')],
      spawns: [spawnItemOf({ agentId: 'thr_a' })],
      landedIds: new Set<string>(),
    })
    expect(displays.map((display) => display.kind)).toEqual([ESpawnDisplayKind.Entry])
  })

  it('groups consecutive landed rows', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [endedEntryOf('thr_a'), endedEntryOf('thr_b')],
      spawns: [
        spawnItemOf({ agentId: 'thr_a', status: EAgentStatus.Finished }),
        spawnItemOf({ agentId: 'thr_b', status: EAgentStatus.Finished }),
      ],
      landedIds: new Set(['thr_a', 'thr_b']),
    })
    expect(displays.map((display) => display.kind)).toEqual([ESpawnDisplayKind.Group])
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
