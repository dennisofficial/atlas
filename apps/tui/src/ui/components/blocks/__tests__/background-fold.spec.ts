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
  entry,
  foldOf,
  groupOf,
  keysOf,
  reported,
  said,
  spawnItemOf,
  operatorSaid,
  thought,
  tools,
  turnEnded,
} from './background-fold-fixtures'

describe('backgroundFoldRowsOf', () => {
  it('folds work and a settled card into one summary and one card above the answer', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry(tools('x1', [call('c1')])),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const folded = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(),
    })

    const fold = foldOf(folded)
    expect(fold.label.startsWith('Worked')).toBe(true)
    expect(keysOf(folded)).toEqual([fold.key, groupOf(folded).key, `${ANSWER_ID}#0`])
    expect(folded.at(-1)).toBe(rows.at(-1))
  })

  it('restores the original chronological rows once opened, with no aggregate card', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry(tools('x1', [call('c1')])),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const folded = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(['fold:bg:t1']),
    })

    expect(keysOf(folded)).toEqual([
      'fold:bg:t1',
      't1',
      'spawn-group:thr_a',
      'x1',
      `${ANSWER_ID}#0`,
      'fold:bg:t1:collapse',
    ])
  })

  it('folds one work part with one card', () => {
    const rows = [entry(thought('t1')), card([spawnItemOf()]), entry(said(`${ANSWER_ID}#0`))]

    const folded = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(),
    })

    expect(folded[0]?.kind).toBe(EFoldRowKind.Fold)
    expect(groupOf(folded)).toBeDefined()
  })

  it('renders a running run in place with its landed card inline', () => {
    const rows = [entry(thought('t1', { streaming: true })), card([spawnItemOf()])]

    const folded = backgroundFoldRowsOf({
      rows,
      running: true,
      answerIds,
      openFolds: new Set(),
    })

    expect(folded.some((row) => row.kind === EFoldRowKind.Fold)).toBe(false)
    expect(keysOf(folded)).toEqual(['t1', 'spawn-group:thr_a'])
  })

  it('keeps a running run in place even when its would-be fold is open', () => {
    const rows = [entry(thought('t1', { streaming: true })), card([spawnItemOf()])]

    const folded = backgroundFoldRowsOf({
      rows,
      running: true,
      answerIds,
      openFolds: new Set(['fold:bg:t1']),
    })

    expect(folded.some((row) => row.kind === EFoldRowKind.Fold)).toBe(false)
    expect(keysOf(folded)).toEqual(['t1', 'spawn-group:thr_a'])
  })

  it('folds a run with a card only once the answer lands', () => {
    const live = [entry(thought('t1', { streaming: true })), card([spawnItemOf()])]
    const answered = [...live, entry(said(`${ANSWER_ID}#0`))]

    expect(
      backgroundFoldRowsOf({ rows: live, running: true, answerIds, openFolds: new Set() }).some(
        (row) => row.kind === EFoldRowKind.Fold,
      ),
    ).toBe(false)

    const after = backgroundFoldRowsOf({
      rows: answered,
      running: false,
      answerIds,
      openFolds: new Set(),
    })
    expect(foldOf(after)).toMatchObject({ key: 'fold:bg:t1', open: false })
    expect(keysOf(after)).toContain(`${ANSWER_ID}#0`)
  })

  it('keeps a failed call visible inside the folded summary', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1', ECallState.Failed)])),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const folded = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(),
    })

    const kept = folded.find(
      (row) => row.kind === ESpawnDisplayKind.Entry && row.entry.kind === EEntryKind.ToolsRan,
    )
    expect(kept === undefined ? undefined : kept.kind).toBe(ESpawnDisplayKind.Entry)
  })

  it('hides progress report rows with the work they belong to', () => {
    const rows = [
      entry(thought('t1')),
      entry(reported('r1', 'thr_a')),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const folded = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(),
    })

    expect(folded.some((row) => row.key === 'r1')).toBe(false)
  })

  it('includes a card that landed after the answer in the aggregate and restores it later', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
      entry(turnEnded()),
      card([spawnItemOf({ agentId: 'thr_b', id: 'spawn-b' })]),
    ]

    const collapsed = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(),
    })
    const aggregate = groupOf(collapsed)
    expect(aggregate.kind === ESpawnDisplayKind.Group && aggregate.members).toHaveLength(2)
    expect(keysOf(collapsed).slice(-2)).toEqual([`${ANSWER_ID}#0`, 'turn-1'])
    expect(foldOf(collapsed).label).toBe('Worked for 12s')

    const opened = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(['fold:bg:t1']),
    })
    expect(keysOf(opened)).toEqual([
      'fold:bg:t1',
      't1',
      'spawn-group:thr_a',
      `${ANSWER_ID}#0`,
      'turn-1',
      'spawn-group:thr_b',
      'fold:bg:t1:collapse',
    ])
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

    const folded = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(),
    })

    expect(folded[0]?.kind).toBe(EFoldRowKind.Fold)
    expect(keysOf(folded)).toEqual(['fold:t1', `${ANSWER_ID}#0`, 'turn-1'])
  })

  it('leaves a single card without work as it is', () => {
    const rows = [card([spawnItemOf()]), entry(said(`${ANSWER_ID}#0`))]

    const folded = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(),
    })

    expect(keysOf(folded)).toEqual(['spawn-group:thr_a', `${ANSWER_ID}#0`])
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
    const folded = backgroundFoldRowsOf({
      rows: lateRows(),
      running: false,
      answerIds,
      openFolds: new Set(),
    })

    expect(keysOf(folded)).toEqual(['fold:t1', `${ANSWER_ID}#0`])
    expect(foldOf(folded).label.startsWith('Worked')).toBe(true)
  })

  it('shows the late ending once, after the reply, when the fold opens', () => {
    const opened = backgroundFoldRowsOf({
      rows: lateRows(),
      running: false,
      answerIds,
      openFolds: new Set(['fold:t1']),
    })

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
    const folded = backgroundFoldRowsOf({
      rows: [
        ...lateRows().slice(0, 3),
        entry(operatorSaid('op-2')),
        entry(shellEnding('sh-end-late')),
      ],
      running: false,
      answerIds,
      openFolds: new Set(),
    })

    expect(keysOf(folded).at(-1)).toBe('sh-end-late')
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

    const folded = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(),
    })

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

    const opened = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(['fold:t1']),
    })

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

    const folded = backgroundFoldRowsOf({ rows, running: true, answerIds, openFolds: new Set() })

    expect(folded.some((row) => row.kind === EFoldRowKind.Fold)).toBe(false)
    expect(keysOf(folded)).toEqual(['t1', 'x1', 'progress', 'sh-end-live'])
  })

  it('draws a card holding only a failed shell, and hides the clean ending with the work', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1')])),
      entry(shellEnding('sh-end-ok')),
      shellCardRow(shellCard()),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const folded = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(),
    })

    expect(keysOf(folded)).toEqual(['fold:bg:t1', 'spawn-group:bg:fold:bg:t1', `${ANSWER_ID}#0`])
    expect(groupOf(folded).members.map((member) => member.item.id)).toEqual(['sh_bad'])
    expect(keysOf(folded)).not.toContain('sh-end-ok')
  })

  it('restores the failed card and the clean ending in order once opened', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1')])),
      entry(shellEnding('sh-end-ok')),
      shellCardRow(shellCard()),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const opened = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(['fold:bg:t1']),
    })

    expect(keysOf(opened)).toEqual([
      'fold:bg:t1',
      't1',
      'x1',
      'sh-end-ok',
      'spawn-group:sh_bad',
      `${ANSWER_ID}#0`,
      'fold:bg:t1:collapse',
    ])
  })

  it('ends an open run with a line that folds it again', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry(tools('x1', [call('c1')])),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const opened = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(['fold:bg:t1']),
    })
    const closed = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set(),
    })

    expect(opened.at(-1)).toMatchObject({
      kind: EFoldRowKind.Collapse,
      foldKey: 'fold:bg:t1',
    })
    expect(closed.some((row) => row.kind === EFoldRowKind.Collapse)).toBe(false)
  })
})
