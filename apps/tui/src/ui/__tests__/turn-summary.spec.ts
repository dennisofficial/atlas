import { describe, expect, it } from 'bun:test'

import { toCallId } from '@dltech/atlas-core'

import {
  EAuthor,
  ECallState,
  EEntryKind,
  type ModelThoughtEntry,
  type OperatorSaidEntry,
  type ToolCall,
  type TranscriptEntry,
  type TurnEndedEntry,
  toolsRanEntry,
} from '../../store'
import { lowerFirst, turnSummariesOf, turnSummaryOf } from '../turn-summary'

const CWD = '/repo'

let ordinal = 0

const call = (args: { name: string; input: unknown; state?: ECallState }): ToolCall => {
  ordinal += 1
  return {
    callId: toCallId(`c${ordinal}`),
    name: args.name,
    input: args.input,
    output: {},
    modelText: '',
    state: args.state ?? ECallState.Ok,
    note: null,
    at: null,
    settledAt: null,
    attachments: [],
  }
}

const read = (path: string): ToolCall =>
  call({ name: 'read', input: { path: `${CWD}/${path}` }, state: ECallState.Ok })

const command = (text: string, state?: ECallState): ToolCall =>
  call({ name: 'bash', input: { command: text }, ...(state === undefined ? {} : { state }) })

const thought = (args: { key: string; streaming?: boolean }): ModelThoughtEntry => ({
  kind: EEntryKind.ModelThought,
  author: EAuthor.Model,
  key: args.key,
  text: 'weighing it',
  streaming: args.streaming ?? false,
  heldOpen: false,
  interrupted: false,
})

const said = (): OperatorSaidEntry => ({
  kind: EEntryKind.OperatorSaid,
  author: EAuthor.Operator,
  key: 'op1',
  text: 'go',
  said: ['go'],
  steer: false,
  skills: [],
  files: [],
  attachments: [],
})

const ended = (key: string): TurnEndedEntry => ({
  kind: EEntryKind.TurnEnded,
  author: EAuthor.Model,
  key,
  text: '',
  durationMs: 12_000,
  outputTokens: 3200,
  endedAt: '2026-12-14T14:02:00.000Z',
  interrupted: false,
})

const tools = (key: string, calls: readonly ToolCall[]): TranscriptEntry =>
  toolsRanEntry({
    key,
    openedBy: calls[0]?.callId ?? toCallId('c0'),
    calls,
  })

describe('turnSummaryOf', () => {
  it('summarises the reads and commands of the turn that a TurnEnded closes', () => {
    const entries: TranscriptEntry[] = [
      said(),
      thought({ key: 't1' }),
      tools('g1', [read('a.ts'), read('b.ts')]),
      tools('g2', [command('bun test')]),
      ended('e1'),
    ]

    const summary = turnSummaryOf({ entries, index: entries.length - 1, cwd: CWD })

    expect(summary.actions).toBe('Read 2 files, ran 1 command')
    expect(summary.failures).toBe(0)
    expect(summary.live).toBeNull()
  })

  it('stops at the previous boundary so an earlier turn never leaks in', () => {
    const entries: TranscriptEntry[] = [
      said(),
      tools('g1', [read('a.ts'), read('b.ts'), command('ls')]),
      ended('e1'),
      said(),
      tools('g2', [read('c.ts')]),
      ended('e2'),
    ]

    const summary = turnSummaryOf({ entries, index: entries.length - 1, cwd: CWD })

    expect(summary.actions).toBe('Read 1 file')
  })

  it('counts the failed calls so the ended line can report them', () => {
    const entries: TranscriptEntry[] = [
      said(),
      tools('g1', [command('bun test', ECallState.Ok), command('bun lint', ECallState.Failed)]),
      ended('e1'),
    ]

    const summary = turnSummaryOf({ entries, index: entries.length - 1, cwd: CWD })

    expect(summary.failures).toBe(1)
  })

  it('reports only that the turn thought when it ran nothing', () => {
    const entries: TranscriptEntry[] = [said(), thought({ key: 't1' }), ended('e1')]

    const summary = turnSummaryOf({ entries, index: entries.length - 1, cwd: CWD })

    expect(summary.actions).toBe('Thought')
  })

  it('gives the live label of the call still running in the open turn', () => {
    const entries: TranscriptEntry[] = [
      said(),
      tools('g1', [read('a.ts')]),
      tools('g2', [command('bun test', ECallState.Pending)]),
    ]

    const summary = turnSummaryOf({ entries, index: entries.length, cwd: CWD })

    expect(summary.live).toBe('Running bun test')
  })
})

describe('turnSummariesOf', () => {
  it('keys each finished turn by its ending entry', () => {
    const entries: TranscriptEntry[] = [
      said(),
      tools('g1', [read('a.ts')]),
      ended('e1'),
      said(),
      tools('g2', [command('bun test')]),
      ended('e2'),
    ]

    const summaries = turnSummariesOf({ entries, cwd: CWD })

    expect(summaries.get('e1')?.actions).toBe('Read 1 file')
    expect(summaries.get('e2')?.actions).toBe('Ran 1 command')
  })
})

describe('lowerFirst', () => {
  it('lowercases only the first letter', () => {
    expect(lowerFirst('Read 4 files')).toBe('read 4 files')
    expect(lowerFirst('Running bun test')).toBe('running bun test')
  })
})
