import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'

import {
  EAuthor,
  EEntryKind,
  EShellTone,
  type ShellCardItem,
  type SpawnItem,
  type ToolRun,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { ERowKind, type ThreadRow, rowsOf } from '../rows'
import { foldedRowsOf } from '../turn-folds'
import { showWorkingOf } from '../components/show-working'
import { sampleEntryOf } from './entry-samples'
import { ANSWER, NONE, call, idsOf, labelOf, stamp } from './fold-fixtures'

const operatorSaid = (key: string): TranscriptEntry => ({
  kind: EEntryKind.OperatorSaid,
  author: EAuthor.Operator,
  key,
  text: 'go',
  said: ['go'],
  steer: false,
  skills: [],
  files: [],
  attachments: [],
})

const toolEntry = (key: string, streaming = false): TranscriptEntry => ({
  ...sampleEntryOf[EEntryKind.ToolsRan],
  key,
  streaming,
  run: {
    key,
    openedBy: 'call_1' as ToolRun['openedBy'],
    calls: [call({ name: 'read' })],
  },
})

const shell = (): ShellCardItem => ({
  id: 'shell:sh_1',
  command: 'bun test',
  tone: EShellTone.Failed,
  at: stamp(3),
  endedAt: stamp(4),
})

const shells = { docked: [], landed: new Map([['shell-1', shell()]]) }

const shellEnded = (): TranscriptEntry => ({
  ...sampleEntryOf[EEntryKind.BackgroundShellEnded],
  key: 'shell-1',
  failed: true,
})

const shellEndedClean = (key = 'shell-ok'): TranscriptEntry => ({
  ...sampleEntryOf[EEntryKind.BackgroundShellEnded],
  key,
})

const NO_SHELLS = { docked: [], landed: new Map() }

const spawnItem = (extra: Partial<SpawnItem> = {}): SpawnItem => ({
  id: 'evt_spawn',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  status: EAgentStatus.Finished,
  at: stamp(3),
  endedAt: stamp(4),
  ...extra,
})

const reported = (args: { key: string; agentId: string; agentType?: string }): TranscriptEntry => ({
  ...sampleEntryOf[EEntryKind.AgentReported],
  key: args.key,
  agentId: args.agentId,
  agentType: args.agentType ?? 'explore',
  report: 'halfway',
})

const ended = (args: { key: string; agentId: string }): TranscriptEntry => ({
  ...sampleEntryOf[EEntryKind.AgentEnded],
  key: args.key,
  agentId: args.agentId,
  report: 'all done',
})

const answer = (): TranscriptEntry => ({
  ...sampleEntryOf[EEntryKind.ModelSaid],
  key: 'answer',
  text: 'done',
})

describe('foldedRowsOf on rows built from a real transcript', () => {
  it('folds a real sub-agent report with the card it belongs to', () => {
    const rows = rowsOf({
      entries: [
        operatorSaid('u1'),
        toolEntry('run-a'),
        shellEnded(),
        reported({ key: 'r1', agentId: 'thr_child' }),
        ended({ key: 'end-1', agentId: 'thr_child' }),
        toolEntry('run-b'),
        answer(),
      ],
      working: false,
      spawns: [spawnItem()],
      landedIds: new Set(['thr_child']),
      shells,
    })
    expect(rows.map((row) => row.kind)).toEqual([
      ERowKind.Message,
      ERowKind.Work,
      ERowKind.Shell,
      ERowKind.Notice,
      ERowKind.Spawn,
      ERowKind.Work,
      ERowKind.Message,
    ])

    const closed = foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWER })
    expect(idsOf(closed)).toEqual([
      'u1',
      'fold:work:run-a',
      'spawn-group:shell:sh_1@answer',
      'answer',
    ])

    const open = foldedRowsOf({
      rows,
      running: false,
      openFolds: new Set(['fold:work:run-a']),
      answerIds: ANSWER,
    })
    expect(idsOf(open)).toEqual([
      'u1',
      'fold:work:run-a',
      'work:run-a',
      'shell:sh_1',
      'r1',
      'evt_spawn',
      'work:run-b',
      'answer',
      'fold:work:run-a:collapse',
    ])
  })

  it('keeps a real report without a landed card in view', () => {
    const rows = rowsOf({
      entries: [
        operatorSaid('u1'),
        toolEntry('run-a'),
        shellEnded(),
        reported({ key: 'r1', agentId: 'thr_missing' }),
        toolEntry('run-b'),
        answer(),
      ],
      working: false,
      spawns: [],
      landedIds: new Set(),
      shells,
    })
    expect(rows.map((row) => row.kind)).toContain(ERowKind.Notice)

    const closed = foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWER })
    expect(idsOf(closed)).toContain('r1')
    expect(idsOf(closed).at(-1)).toBe('answer')
  })

  it('keeps a teammate report outside the card aggregate', () => {
    const rows = rowsOf({
      entries: [
        operatorSaid('u1'),
        toolEntry('run-a'),
        shellEnded(),
        reported({ key: 'msg', agentId: 'thr_team', agentType: 'teammate' }),
        toolEntry('run-b'),
        answer(),
      ],
      working: false,
      spawns: [],
      landedIds: new Set(),
      shells,
    })
    const report = rows.find((row) => row.id === 'msg')
    expect(report).toMatchObject({ kind: ERowKind.Message, report: true })

    const closed = foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWER })
    expect(idsOf(closed)).toContain('msg')
    expect(idsOf(closed).at(-1)).toBe('answer')
  })

  it('labels a working run Working and holds its fold key from the first row until the answer', () => {
    const streamed = (): TranscriptEntry => ({
      ...sampleEntryOf[EEntryKind.ModelSaid],
      key: 'note',
      text: 'halfway',
      streaming: true,
    })

    const liveRows = (extra: boolean): ThreadRow[] =>
      rowsOf({
        entries: [
          operatorSaid('u1'),
          toolEntry('run-a'),
          shellEnded(),
          toolEntry('run-b', true),
          ...(extra ? [streamed()] : []),
        ],
        working: true,
        shells,
      })

    const before = foldedRowsOf({
      rows: liveRows(false),
      running: true,
      openFolds: NONE,
      answerIds: ANSWER,
    })
    const after = foldedRowsOf({
      rows: liveRows(true),
      running: true,
      openFolds: NONE,
      answerIds: ANSWER,
    })

    expect(labelOf(before, 'fold:work:run-a')).toBe('Working')
    expect(labelOf(after, 'fold:work:run-a')).toBe('Working')
    expect(idsOf(after)).toEqual([
      'u1',
      'fold:work:run-a',
      'work:run-b',
      'note',
      'spawn-group:shell:sh_1@work:run-a',
    ])
    expect(idsOf(after).filter((id) => id === 'work:run-b')).toHaveLength(1)
    expect(showWorkingOf({ rows: after, working: true, waking: false })).toBe(false)
  })

  it('draws a run of cards with no work without a fold', () => {
    const rows = rowsOf({
      entries: [operatorSaid('u1'), shellEnded()],
      working: false,
      shells,
    })
    expect(foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWER })).toEqual(rows)
  })
})

describe('a background shell that finished cleanly', () => {
  const rowsOfCleanEnding = (): ThreadRow[] =>
    rowsOf({
      entries: [
        operatorSaid('u1'),
        toolEntry('run-a'),
        shellEndedClean(),
        toolEntry('run-b'),
        answer(),
      ],
      working: false,
      shells: NO_SHELLS,
    })

  it('draws its ending as a notice row rather than a card', () => {
    expect(rowsOfCleanEnding().map((row) => row.kind)).toEqual([
      ERowKind.Message,
      ERowKind.Work,
      ERowKind.Notice,
      ERowKind.Work,
      ERowKind.Message,
    ])
  })

  it('folds the ending away with the work', () => {
    const closed = foldedRowsOf({
      rows: rowsOfCleanEnding(),
      running: false,
      openFolds: NONE,
      answerIds: ANSWER,
    })

    expect(idsOf(closed)).toEqual(['u1', 'fold:work:run-a', 'answer'])
  })

  it('shows the ending in order once the fold opens', () => {
    const open = foldedRowsOf({
      rows: rowsOfCleanEnding(),
      running: false,
      openFolds: new Set(['fold:work:run-a']),
      answerIds: ANSWER,
    })

    expect(idsOf(open)).toEqual([
      'u1',
      'fold:work:run-a',
      'work:run-a',
      'shell-ok',
      'work:run-b',
      'answer',
      'fold:work:run-a:collapse',
    ])
  })

  it('keeps the ending in a still-running turn instead of folding it', () => {
    const progress = (): TranscriptEntry => ({
      ...sampleEntryOf[EEntryKind.ModelSaid],
      key: 'progress',
      text: 'checking',
    })
    const rows = rowsOf({
      entries: [operatorSaid('u1'), toolEntry('run-a'), progress(), shellEndedClean()],
      working: true,
      shells: NO_SHELLS,
    })

    const folded = foldedRowsOf({ rows, running: true, openFolds: NONE, answerIds: ANSWER })

    expect(folded.some((row) => row.kind === ERowKind.Fold)).toBe(false)
    expect(idsOf(folded)).toEqual(idsOf(rows))
  })
})

describe('a clean ending that outlived the reply', () => {
  const rowsOutlivingReply = (): ThreadRow[] =>
    rowsOf({
      entries: [operatorSaid('u1'), toolEntry('run-a'), answer(), shellEndedClean()],
      working: false,
      shells: NO_SHELLS,
    })

  it('hides the late ending under the summary of the run it belongs to', () => {
    const closed = foldedRowsOf({
      rows: rowsOutlivingReply(),
      running: false,
      openFolds: NONE,
      answerIds: ANSWER,
    })

    expect(idsOf(closed)).toEqual(['u1', 'fold:work:run-a', 'answer'])
  })

  it('shows the late ending once, after the reply, when the fold opens', () => {
    const open = foldedRowsOf({
      rows: rowsOutlivingReply(),
      running: false,
      openFolds: new Set(['fold:work:run-a']),
      answerIds: ANSWER,
    })

    expect(idsOf(open)).toEqual([
      'u1',
      'fold:work:run-a',
      'work:run-a',
      'answer',
      'shell-ok',
      'fold:work:run-a:collapse',
    ])
  })

  it('gives a late ending after a reply with no work its own summary', () => {
    const rows = rowsOf({
      entries: [operatorSaid('u1'), answer(), shellEndedClean()],
      working: false,
      shells: NO_SHELLS,
    })
    const closed = foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWER })

    expect(idsOf(closed)).toEqual(['u1', 'fold:answer', 'answer'])
  })

  it('hides a late ending in a run whose card is its only work', () => {
    const rows = rowsOf({
      entries: [operatorSaid('u1'), shellEnded(), answer(), shellEndedClean()],
      working: false,
      shells,
    })
    const closed = foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWER })
    const open = foldedRowsOf({
      rows,
      running: false,
      openFolds: new Set(['fold:shell:sh_1']),
      answerIds: ANSWER,
    })

    expect(idsOf(closed)).not.toContain('shell-ok')
    expect(idsOf(closed).at(-1)).toBe('answer')
    expect(idsOf(open)).toContain('shell-ok')
    expect(idsOf(open).filter((id) => id === 'shell-ok')).toHaveLength(1)
  })

  it('leaves an ending after an operator message visible below it', () => {
    const rows = rowsOf({
      entries: [
        operatorSaid('u1'),
        toolEntry('run-a'),
        answer(),
        operatorSaid('u2'),
        shellEndedClean(),
      ],
      working: false,
      shells: NO_SHELLS,
    })
    const closed = foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWER })

    expect(idsOf(closed)).toEqual(['u1', 'work:run-a', 'answer', 'u2', 'shell-ok'])
  })
})
