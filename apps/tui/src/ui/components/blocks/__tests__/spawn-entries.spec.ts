import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'
import {
  EAuthor,
  ECallState,
  EEntryKind,
  type SpawnItem,
  type ToolCall,
  type ToolsRanEntry,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { ESpawnDisplayKind, spawnDisplayEntriesOf } from '../spawn-entries'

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

const saidEntryOf = (key: string): TranscriptEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key,
  text: 'hi',
  streaming: false,
  interrupted: false,
  muted: false,
})

describe('spawnDisplayEntriesOf', () => {
  it('claims a spawn tool call out of the run into a lone spawn row', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [toolsEntryOf([spawnCallOf('thr_a')])],
      spawns: [spawnItemOf({ agentId: 'thr_a' })],
    })
    expect(displays).toHaveLength(1)
    expect(displays[0]?.kind).toBe(ESpawnDisplayKind.Spawn)
  })

  it('groups two or more consecutive claimed spawns', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [toolsEntryOf([spawnCallOf('thr_a'), spawnCallOf('thr_b')])],
      spawns: [spawnItemOf({ agentId: 'thr_a' }), spawnItemOf({ agentId: 'thr_b' })],
    })
    expect(displays).toHaveLength(1)
    expect(displays[0]?.kind).toBe(ESpawnDisplayKind.Group)
  })

  it('keeps a non-spawn call in a tool run of its own', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [toolsEntryOf([callOf({ callId: 'call-1', name: 'read' }), spawnCallOf('thr_a')])],
      spawns: [spawnItemOf({ agentId: 'thr_a' })],
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Spawn,
    ])
    const run = displays[0]?.kind === ESpawnDisplayKind.Entry ? displays[0].entry : undefined
    expect(run?.kind === EEntryKind.ToolsRan && run.run.calls).toHaveLength(1)
  })

  it('leaves a run with no spawn untouched', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [toolsEntryOf([callOf({ callId: 'call-1', name: 'read' })])],
      spawns: [],
    })
    expect(displays).toHaveLength(1)
    expect(displays[0]?.kind).toBe(ESpawnDisplayKind.Entry)
  })

  it('keeps non-tool entries in place', () => {
    const displays = spawnDisplayEntriesOf({ entries: [saidEntryOf('a1')], spawns: [] })
    expect(displays.map((display) => display.kind)).toEqual([ESpawnDisplayKind.Entry])
  })

  it('renders an unclaimed leftover spawn at the end', () => {
    const displays = spawnDisplayEntriesOf({
      entries: [saidEntryOf('a1')],
      spawns: [spawnItemOf({ agentId: 'thr_orphan' })],
    })
    expect(displays.map((display) => display.kind)).toEqual([
      ESpawnDisplayKind.Entry,
      ESpawnDisplayKind.Spawn,
    ])
  })
})
