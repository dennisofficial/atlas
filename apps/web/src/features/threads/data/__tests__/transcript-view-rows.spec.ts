import { describe, expect, it } from 'bun:test'

import {
  durableEntries,
  eventsFromWire,
  EThinkingVisibility,
  type TranscriptFold,
} from '@dltech/atlas-client/transcript'
import { EResumePoint, type ResumePoint } from '@dltech/atlas-core'
import type { WireEvent } from '@dltech/atlas-wire/web'

import {
  durableTranscriptOf,
  ETranscriptKind,
  isTextStreaming,
  transcriptViewOf,
  type TranscriptRow,
} from '../transcript-items'

const atOfSeq = (seq: number): string => `2026-12-29T10:00:${String(seq).padStart(2, '0')}.000Z`

const wire = (seq: number, body: Record<string, unknown>): WireEvent => ({
  id: `evt_${seq}`,
  threadId: 'thr_1',
  seq,
  runId: 'run_1',
  depth: 0,
  at: atOfSeq(seq),
  type: String(body.type),
  body: JSON.stringify(body),
})

const said = (seq: number) => wire(seq, { type: 'user-said', text: 'go' })
const called = (args: { seq: number; name: string; input?: unknown }) =>
  wire(args.seq, {
    type: 'tool-called',
    callId: `call_${args.seq}`,
    name: args.name,
    input: args.input ?? { command: 'ls' },
    ordinal: args.seq,
  })
const spawnCalled = (args: { seq: number; agentType: string }) =>
  called({
    seq: args.seq,
    name: 'agent_spawn',
    input: { agentType: args.agentType, intent: 'vault audit', brief: 'Audit the vault' },
  })
const spawned = (args: { seq: number; agentType: string }) =>
  wire(args.seq, {
    type: 'agent-spawned',
    agentId: `thr_${args.agentType}`,
    agentType: args.agentType,
    intent: 'vault audit',
    mode: 'fresh',
  })

type ViewOptions = Omit<Parameters<typeof transcriptViewOf>[0], 'durable' | 'live'>

const rowsOf = (args: { events: WireEvent[]; options?: ViewOptions }): TranscriptRow[] =>
  transcriptViewOf({
    durable: durableTranscriptOf({ events: eventsFromWire(args.events) }),
    live: [],
    ...args.options,
  }).items

const kindsOf = (rows: readonly TranscriptRow[]) => rows.map((row) => row.kind)

describe('the rows of one tool run', () => {
  const run = [
    said(1),
    called({ seq: 2, name: 'bash' }),
    called({ seq: 3, name: 'read', input: { path: 'a.ts' } }),
    called({ seq: 4, name: 'browser', input: { action: 'click', tabId: 'tab_1' } }),
    called({ seq: 5, name: 'bash' }),
    spawnCalled({ seq: 6, agentType: 'explore' }),
    called({ seq: 7, name: 'bash' }),
    spawned({ seq: 8, agentType: 'explore' }),
  ]

  it('numbers each tool row by its place in the run, after browser and spawn cards', () => {
    const rows = rowsOf({ events: run })
    const [, first] = rows
    if (first === undefined) throw new Error('expected a tool row')
    expect(rows.slice(1).map((row) => [row.kind, row.id])).toEqual([
      [ETranscriptKind.Tools, first.id],
      [ETranscriptKind.Browser, 'call_4'],
      [ETranscriptKind.Tools, `${first.id}#2`],
      [ETranscriptKind.Spawn, rows[4]?.id ?? ''],
      [ETranscriptKind.Tools, `${first.id}#4`],
    ])
  })

  it('keeps adjacent calls in one row and stamps each row with its first call', () => {
    const rows = rowsOf({ events: run })
    expect(
      rows.map((row) => (row.kind === ETranscriptKind.Tools ? row.calls.map((c) => c.id) : [])),
    ).toEqual([[], ['call_2', 'call_3'], [], ['call_5'], [], ['call_7']])
    expect(rows.map((row) => row.at)).toEqual([1, 2, 4, 5, 8, 7].map(atOfSeq))
  })

  it('reads a waiting browser call as stopped once the turn is over', () => {
    const labelOf = (options: ViewOptions) => {
      const card = rowsOf({ events: run, options }).find(
        (row) => row.kind === ETranscriptKind.Browser,
      )
      return card?.kind === ETranscriptKind.Browser ? card.group.actions[0]?.label : undefined
    }
    const waiting = labelOf({})
    expect(labelOf({ activeBrowser: true })).toBe(waiting)
    expect(labelOf({ activeBrowser: false })).not.toBe(waiting)
  })

  it('says a call runs on the server while its task is open', () => {
    const events = [
      said(1),
      called({ seq: 2, name: 'mcp__paper__get_guide', input: {} }),
      wire(3, {
        type: 'tool-result',
        callId: 'call_2',
        name: 'mcp__paper__get_guide',
        output: { status: 'working' },
        modelText: '',
      }),
    ]
    const elapsedOf = (options: ViewOptions) => {
      const row = rowsOf({ events, options })[1]
      return row?.kind === ETranscriptKind.Tools ? row.calls[0]?.elapsed : undefined
    }
    expect(elapsedOf({})).toBe('1s')
    expect(elapsedOf({ openTaskCallIds: new Set(['call_2']) })).toBe('Running on the server')
  })
})

describe('the spawns a surface claims', () => {
  const events = [
    said(1),
    spawnCalled({ seq: 2, agentType: 'explore' }),
    spawned({ seq: 3, agentType: 'explore' }),
    spawned({ seq: 4, agentType: 'teammate' }),
  ]
  const agentsOf = (options: ViewOptions) =>
    rowsOf({ events, options }).flatMap((row) =>
      row.kind === ETranscriptKind.Spawn ? [row.agentType] : [],
    )

  it('shows every spawn by default and only teammates when the surface lists its agents', () => {
    expect(agentsOf({})).toEqual(['explore', 'teammate'])
    expect(agentsOf({ claimSpawns: true })).toEqual(['explore', 'teammate'])
    expect(agentsOf({ claimSpawns: false })).toEqual(['teammate'])
  })

  it('leaves the call of an unclaimed spawn as a tool row', () => {
    expect(kindsOf(rowsOf({ events, options: { claimSpawns: false } }))).toEqual([
      ETranscriptKind.User,
      ETranscriptKind.Tools,
      ETranscriptKind.Spawn,
    ])
  })
})

describe('the resume point of a stopped turn', () => {
  const resume: ResumePoint = { kind: EResumePoint.ToolInterrupted, callIds: ['call_1'] }
  const durable = durableTranscriptOf({
    events: eventsFromWire([
      said(1),
      wire(2, { type: 'assistant-said', parts: [{ type: 'text', text: 'one' }] }),
      said(3),
      wire(4, { type: 'assistant-said', parts: [{ type: 'text', text: 'two' }] }),
      said(5),
      wire(6, { type: 'assistant-said', parts: [{ type: 'text', text: 'three' }] }),
    ]),
  })
  const resumesOf = (args: { stopped: readonly number[]; resume?: ResumePoint | null }) => {
    const entries = durable.entries.map((entry, index) =>
      args.stopped.includes(index) ? { ...entry, stopped: true as const } : entry,
    )
    const { items } = transcriptViewOf({
      durable: { ...durable, entries },
      live: [],
      resume: args.resume,
    })
    return items.map((item) => ('resume' in item ? item.resume : undefined))
  }

  it('lands on the last stopped reply only', () => {
    expect(resumesOf({ stopped: [1, 3], resume })).toEqual([
      undefined,
      undefined,
      undefined,
      resume,
      undefined,
      undefined,
    ])
  })

  it('lands on a stopped thought', () => {
    const thinking = durableTranscriptOf({
      events: eventsFromWire([
        said(1),
        wire(2, { type: 'assistant-said', parts: [{ type: 'reasoning', text: 'hm' }] }),
      ]),
    })
    const { items } = transcriptViewOf({
      durable: {
        ...thinking,
        entries: thinking.entries.map((entry) => ({ ...entry, stopped: true as const })),
      },
      live: [],
      thinking: EThinkingVisibility.Keep,
      resume,
    })
    expect(items[1]).toMatchObject({ kind: ETranscriptKind.Thought, resume })
  })

  it('lands nowhere without a stopped reply or without a resume point', () => {
    const nowhere = Array.from({ length: 6 }, () => undefined)
    expect(resumesOf({ stopped: [], resume })).toEqual(nowhere)
    expect(resumesOf({ stopped: [3], resume: null })).toEqual(nowhere)
    expect(resumesOf({ stopped: [3] })).toEqual(nowhere)
  })
})

describe('the durable part of a transcript', () => {
  it('takes its entries from the given fold, which sees the events and the plugin entries', () => {
    const events = eventsFromWire([said(1)])
    const pluginEntries = [] as const
    const seen: Parameters<TranscriptFold>[0][] = []
    const fold: TranscriptFold = (input) => {
      seen.push(input)
      return []
    }
    expect(durableTranscriptOf({ events, pluginEntries, fold }).entries).toEqual([])
    expect(seen).toHaveLength(1)
    expect(seen[0]?.events).toBe(events)
    expect(seen[0]?.pluginEntries).toBe(pluginEntries)
    expect(durableTranscriptOf({ events }).entries).toEqual(durableEntries({ events }))
  })

  it('collects the stamps, the fast replies, the spawns and the reports of its events', () => {
    const durable = durableTranscriptOf({
      events: eventsFromWire([
        said(1),
        spawned({ seq: 2, agentType: 'explore' }),
        wire(3, {
          type: 'agent-reported',
          agentId: 'thr_explore',
          agentType: 'explore',
          intent: 'vault audit',
          prose: 'Halfway there',
          kind: 'progress',
        }),
        wire(4, { type: 'assistant-said', parts: [{ type: 'text', text: 'ok' }], fast: true }),
        wire(5, { type: 'assistant-said', parts: [{ type: 'text', text: 'ok' }] }),
      ]),
    })
    expect([...durable.stamps]).toEqual([1, 2, 3, 4, 5].map((seq) => [`evt_${seq}`, atOfSeq(seq)]))
    expect([...durable.fast]).toEqual(['evt_4'])
    expect(durable.spawns.map((spawn) => spawn.agentId)).toEqual(['thr_explore'])
    expect(durable.reports.map((report) => report.id)).toEqual(['evt_3'])
  })
})

describe('isTextStreaming', () => {
  it('is true for a streaming reply and false for a streaming thought', () => {
    const reply = { kind: ETranscriptKind.Agent, id: 'a', text: 'x', streaming: true } as const
    const thought = {
      kind: ETranscriptKind.Thought,
      id: 'b',
      text: 'x',
      streaming: true,
      heldOpen: false,
    } as const
    expect(isTextStreaming([thought, reply])).toBe(true)
    expect(isTextStreaming([thought, { ...reply, streaming: false }])).toBe(false)
  })
})
