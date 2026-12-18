import { describe, expect, it } from 'bun:test'

import {
  EAuthor,
  ECallState,
  ECardMemberKind,
  EEntryKind,
  EShellTone,
  type ShellCardItem,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { EFoldRowKind } from '../../../../store/turn-folds'
import { backgroundFoldRowsOf } from '../background-fold'
import { ESpawnDisplayKind, type SpawnDisplayEntry } from '../spawn-entries'
import {
  ANSWER_ID,
  AT,
  answerIds,
  call,
  card,
  dock,
  entry,
  foldOf,
  keysOf,
  operatorSaid,
  said,
  spawnItemOf,
  thought,
  tools,
  turnEnded,
} from './background-fold-fixtures'

const secondTurnAnswers = new Set([ANSWER_ID, 'evt_answer2'])

const foldedOf = (
  rows: readonly SpawnDisplayEntry[],
  over: Partial<Parameters<typeof backgroundFoldRowsOf>[0]> = {},
) => backgroundFoldRowsOf({ rows, running: false, answerIds, openFolds: new Set(), ...over })

const isFold = (rows: readonly { kind: string }[]): boolean =>
  rows.some((row) => row.kind === EFoldRowKind.Fold)

describe('a card that lands after a reply', () => {
  it('stays in place between the work and the reply', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry(tools('x1', [call('c1')])),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    expect(keysOf(foldedOf(rows))).toEqual(['t1', 'spawn-group:thr_a', 'x1', `${ANSWER_ID}#0`])
  })

  it('renders below the last reply when no turn follows it', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1')])),
      entry(said(`${ANSWER_ID}#0`)),
      entry(turnEnded()),
      card([spawnItemOf({ agentId: 'thr_b', id: 'spawn-b' })]),
    ]

    expect(keysOf(foldedOf(rows))).toEqual([
      't1',
      'x1',
      `${ANSWER_ID}#0`,
      'turn-1',
      'spawn-group:thr_b',
    ])
  })

  it('renders the card, then the turn it woke, in that order', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1')])),
      entry(said('interim', 'Reading the rest.')),
      entry(tools('x2', [call('c2')])),
      entry(said(`${ANSWER_ID}#0`)),
      entry(turnEnded()),
      card([spawnItemOf()]),
      entry(thought('t2')),
      entry(tools('x3', [call('c3')])),
      entry(said('interim2', 'Checking the diff.')),
      entry(tools('x4', [call('c4')])),
      entry(said('evt_answer2#0')),
      entry(turnEnded({ key: 'turn-2' })),
    ]

    expect(keysOf(foldedOf(rows, { answerIds: secondTurnAnswers }))).toEqual([
      'fold:t1',
      `${ANSWER_ID}#0`,
      'turn-1',
      'spawn-group:thr_a',
      'fold:t2',
      'evt_answer2#0',
      'turn-2',
    ])
  })

  it('holds the card above the running turn and leaves the dock last', () => {
    const rows = [
      card([spawnItemOf()]),
      entry(thought('t2', { streaming: true })),
      dock([spawnItemOf({ agentId: 'thr_b', id: 'spawn-b' })]),
    ]

    const folded = foldedOf(rows, { running: true })

    expect(isFold(folded)).toBe(false)
    expect(keysOf(folded)).toEqual(['spawn-group:thr_a', 't2', 'spawn-dock'])
  })

  it('does not fold the work on either side of the card together', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1')])),
      card([spawnItemOf()]),
      entry(tools('x2', [call('c2')])),
      entry(tools('x3', [call('c3')])),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const folded = foldedOf(rows)

    expect(isFold(folded)).toBe(false)
    expect(keysOf(folded)).toEqual(['t1', 'x1', 'spawn-group:thr_a', 'x2', 'x3', `${ANSWER_ID}#0`])
  })

  it('keeps a card without work and the reply under it', () => {
    const rows = [card([spawnItemOf()]), entry(said(`${ANSWER_ID}#0`))]

    expect(keysOf(foldedOf(rows))).toEqual(['spawn-group:thr_a', `${ANSWER_ID}#0`])
  })

  it('keeps the dock last when a card landed before the reply', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
      dock([spawnItemOf({ agentId: 'thr_b', id: 'spawn-b' })]),
    ]

    expect(keysOf(foldedOf(rows))).toEqual([
      't1',
      'spawn-group:thr_a',
      `${ANSWER_ID}#0`,
      'spawn-dock',
    ])
  })
})

const shellEnding = (key: string, failed = false): TranscriptEntry => ({
  kind: EEntryKind.BackgroundShellEnded,
  author: EAuthor.Model,
  key,
  text: 'Background shell `bun test` completed (exit code 0)',
  shellId: 'sh_1',
  output: '261 pass\n',
  failed,
})

const shellCard = (over: Partial<ShellCardItem> = {}): ShellCardItem => ({
  id: 'sh_bad',
  command: 'bun run lint',
  tone: EShellTone.Failed,
  at: AT,
  endedAt: AT,
  ...over,
})

const shellCardRow = (item: ShellCardItem): SpawnDisplayEntry => ({
  kind: ESpawnDisplayKind.Group,
  key: `spawn-group:${item.id}`,
  members: [{ kind: ECardMemberKind.Shell, item }],
})

describe('a clean shell ending that outlived the reply', () => {
  const lateRows = () => [
    entry(thought('t1')),
    entry(tools('x1', [call('c1')])),
    entry(said(`${ANSWER_ID}#0`)),
    entry(shellEnding('sh-end-late')),
  ]

  it('folds the late ending under the summary of the run it belongs to', () => {
    const folded = foldedOf(lateRows())

    expect(keysOf(folded)).toEqual(['fold:t1', `${ANSWER_ID}#0`])
    expect(foldOf(folded).label.startsWith('Worked')).toBe(true)
  })

  it('shows the late ending once, after the reply, when the fold opens', () => {
    const opened = foldedOf(lateRows(), { openFolds: new Set(['fold:t1']) })

    expect(keysOf(opened)).toEqual([
      'fold:t1',
      't1',
      'x1',
      `${ANSWER_ID}#0`,
      'sh-end-late',
      'fold:t1:collapse',
    ])
  })

  it('leaves an ending after an operator message to the run that follows', () => {
    const folded = foldedOf([
      ...lateRows().slice(0, 3),
      entry(operatorSaid('op-2')),
      entry(shellEnding('sh-end-late')),
    ])

    expect(keysOf(folded).at(-1)).toBe('sh-end-late')
  })
})

describe('a failed shell card in the timeline', () => {
  const rowsOf = () => [
    entry(thought('t1')),
    entry(tools('x1', [call('c1')])),
    entry(shellEnding('sh-end-ok')),
    shellCardRow(shellCard()),
    entry(said(`${ANSWER_ID}#0`)),
  ]

  it('draws the card after the clean ending and hides neither', () => {
    const folded = foldedOf(rowsOf())

    expect(isFold(folded)).toBe(false)
    expect(keysOf(folded)).toEqual([
      't1',
      'x1',
      'sh-end-ok',
      'spawn-group:sh_bad',
      `${ANSWER_ID}#0`,
    ])
  })

  it('keeps a failed shell card after the reply that preceded it', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1')])),
      entry(said(`${ANSWER_ID}#0`)),
      shellCardRow(shellCard()),
    ]

    expect(keysOf(foldedOf(rows))).toEqual(['t1', 'x1', `${ANSWER_ID}#0`, 'spawn-group:sh_bad'])
  })
})

describe('backgroundFoldRowsOf over background shell endings', () => {
  it('folds two shells that finished cleanly into the work summary, with no card', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1'), call('c2')])),
      entry(shellEnding('sh-end-1')),
      entry(shellEnding('sh-end-2')),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const folded = foldedOf(rows)

    expect(folded[0]?.kind).toBe(EFoldRowKind.Fold)
    expect(keysOf(folded)).toEqual(['fold:t1', `${ANSWER_ID}#0`])
  })

  it('shows both ending rows in order once the fold opens', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1'), call('c2')])),
      entry(shellEnding('sh-end-1')),
      entry(shellEnding('sh-end-2')),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const opened = foldedOf(rows, { openFolds: new Set(['fold:t1']) })

    expect(keysOf(opened)).toEqual([
      'fold:t1',
      't1',
      'x1',
      'sh-end-1',
      'sh-end-2',
      `${ANSWER_ID}#0`,
      'fold:t1:collapse',
    ])
  })

  it('keeps a clean ending in a still-running turn instead of folding it', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1')])),
      entry(said('progress')),
      entry(shellEnding('sh-end-live')),
    ]

    const folded = foldedOf(rows, { running: true })

    expect(isFold(folded)).toBe(false)
    expect(keysOf(folded)).toEqual(['t1', 'x1', 'progress', 'sh-end-live'])
  })

  it('leaves a run without cards to the existing turn fold', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1')])),
      entry(said('interim', 'Reading the rest.')),
      entry(tools('x2', [call('c2')])),
      entry(said(`${ANSWER_ID}#0`)),
      entry(turnEnded()),
    ]

    const folded = foldedOf(rows)

    expect(folded[0]?.kind).toBe(EFoldRowKind.Fold)
    expect(keysOf(folded)).toEqual(['fold:t1', `${ANSWER_ID}#0`, 'turn-1'])
  })
})

describe('backgroundFoldRowsOf over failed work', () => {
  it('keeps a failed call visible next to the card that landed with it', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1', ECallState.Failed)])),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const folded = foldedOf(rows)

    expect(keysOf(folded)).toEqual(['t1', 'x1', 'spawn-group:thr_a', `${ANSWER_ID}#0`])
    const failed = folded.find(
      (row) => row.kind === ESpawnDisplayKind.Entry && row.entry.kind === EEntryKind.ToolsRan,
    )
    expect(failed?.kind).toBe(ESpawnDisplayKind.Entry)
  })
})
