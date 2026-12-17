import { describe, expect, it } from 'bun:test'

import { ECallState, EEntryKind } from '@dltech/atlas-client/transcript'

import { EFoldRowKind } from '../../../../store/turn-folds'
import { backgroundFoldRowsOf } from '../background-fold'
import { ESpawnDisplayKind } from '../spawn-entries'
import {
  ANSWER_ID,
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
      openFolds: new Set([`fold:bg:${ANSWER_ID}#0`]),
    })

    expect(keysOf(folded)).toEqual([
      'fold:bg:evt_answer#0',
      't1',
      'spawn-group:thr_a',
      'x1',
      `${ANSWER_ID}#0`,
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

  it('keeps the live work behind a summary while it is still running', () => {
    const rows = [entry(thought('t1', { streaming: true })), card([spawnItemOf()])]

    const folded = backgroundFoldRowsOf({
      rows,
      running: true,
      answerIds,
      openFolds: new Set(),
    })

    expect(keysOf(folded)).toEqual(['fold:bg:t1', 'spawn-group:bg:fold:bg:t1'])
    expect(foldOf(folded).label).toBe('Working')
    expect(foldOf(folded).open).toBe(false)
  })

  it('restores mixed running and ended work when the live summary is opened', () => {
    const rows = [entry(thought('t1', { streaming: true })), card([spawnItemOf()])]

    const folded = backgroundFoldRowsOf({
      rows,
      running: true,
      answerIds,
      openFolds: new Set(['fold:bg:t1']),
    })

    expect(keysOf(folded)).toEqual(['fold:bg:t1', 't1', 'spawn-group:thr_a'])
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
      openFolds: new Set([`fold:bg:${ANSWER_ID}#0`]),
    })
    expect(keysOf(opened)).toEqual([
      'fold:bg:evt_answer#0',
      't1',
      'spawn-group:thr_a',
      `${ANSWER_ID}#0`,
      'turn-1',
      'spawn-group:thr_b',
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
    expect(keysOf(folded)).toEqual(['fold:evt_answer#0', `${ANSWER_ID}#0`, 'turn-1'])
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
