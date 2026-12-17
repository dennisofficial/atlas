import { describe, expect, it } from 'bun:test'

import { EFoldRowKind } from '../../../../store/turn-folds'
import { backgroundFoldRowsOf } from '../background-fold'
import {
  ANSWER_ID,
  answerIds,
  attachment,
  call,
  card,
  dock,
  ended,
  entry,
  foldOf,
  keysOf,
  operatorSaid,
  reported,
  said,
  spawnItemOf,
  thought,
  tools,
  turnEnded,
} from './background-fold-fixtures'

const unique = (keys: readonly string[]): boolean => new Set(keys).size === keys.length

const foldedOf = (rows: Parameters<typeof backgroundFoldRowsOf>[0]['rows']) =>
  backgroundFoldRowsOf({ rows, running: false, answerIds, openFolds: new Set() })

describe('backgroundFoldRowsOf reports', () => {
  it('removes a matched report from the work it belongs to without drawing it twice', () => {
    const rows = [
      entry(thought('t1')),
      entry(reported('r1', 'thr_a')),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const collapsed = foldedOf(rows)
    expect(keysOf(collapsed).filter((key) => key === 'r1')).toHaveLength(0)
    expect(unique(keysOf(collapsed))).toBe(true)

    const opened = backgroundFoldRowsOf({
      rows,
      running: false,
      answerIds,
      openFolds: new Set([`fold:bg:${ANSWER_ID}#0`]),
    })
    expect(keysOf(opened).filter((key) => key === 'r1')).toHaveLength(1)
    expect(unique(keysOf(opened))).toBe(true)
  })

  it('keeps a report from another agent visible between two work segments', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1')])),
      entry(reported('r1', 'thr_other')),
      entry(thought('t2')),
      entry(tools('x2', [call('c2')])),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const folded = foldedOf(rows)
    expect(keysOf(folded)).toEqual([
      't1',
      'x1',
      'r1',
      `fold:bg:${ANSWER_ID}#0`,
      `spawn-group:bg:fold:bg:${ANSWER_ID}#0`,
      `${ANSWER_ID}#0`,
    ])
    expect(unique(keysOf(folded))).toBe(true)
  })

  it('keeps a report from a teammate without a card visible after the answer', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
      entry(reported('r1', 'thr_teammate')),
    ]

    expect(keysOf(foldedOf(rows)).slice(-2)).toEqual([`${ANSWER_ID}#0`, 'r1'])
  })

  it('keeps an unmatched ending visible', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry(ended({ key: 'end-1', agentId: 'thr_teammate' })),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    expect(keysOf(foldedOf(rows))).toContain('end-1')
  })

  it('keeps a failed ending for the carded agent visible', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry(ended({ key: 'end-1', agentId: 'thr_a', failed: true })),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    expect(keysOf(foldedOf(rows))).toContain('end-1')
  })

  it('keeps a matched report visible when it carries attachments', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry({ ...reported('r1', 'thr_a'), attachments: [attachment('up_1')] }),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    expect(keysOf(foldedOf(rows))).toContain('r1')
  })
})

describe('backgroundFoldRowsOf boundaries', () => {
  it('does not fold a run whose only background is a card and a report', () => {
    const rows = [
      entry(reported('r1', 'thr_other')),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const folded = foldedOf(rows)
    expect(folded.some((row) => row.kind === EFoldRowKind.Fold)).toBe(false)
    expect(unique(keysOf(folded))).toBe(true)
  })

  it('puts late cards above an answer without adding a divider when there was no work', () => {
    const rows = [
      entry(said('note')),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
      entry(turnEnded()),
      card([spawnItemOf({ id: 'spawn-b', agentId: 'thr_b' })]),
    ]
    const folded = foldedOf(rows)
    expect(keysOf(folded)).toEqual([
      'note',
      `spawn-group:bg:fold:bg:${ANSWER_ID}#0`,
      `${ANSWER_ID}#0`,
      'turn-1',
    ])
    const group = folded[1]
    expect(group && 'members' in group ? group.members : []).toHaveLength(2)
  })

  it('keeps a non-card turn and its footer when a card sits on another turn', () => {
    const rows = [
      entry(thought('t1')),
      entry(tools('x1', [call('c1')])),
      entry(said('interim', 'Reading the rest of the files before I answer. '.padEnd(220, 'x'))),
      entry(tools('x2', [call('c2')])),
      entry(said(`${ANSWER_ID}#0`, '# Answer\n\nAll done.')),
      entry(turnEnded()),
      entry(operatorSaid('u2')),
      entry(thought('t2')),
      card([spawnItemOf()]),
      entry(said('evt_answer2#0')),
    ]

    const folded = foldedOf(rows)
    expect(keysOf(folded)).toEqual([
      'fold:evt_answer#0',
      `${ANSWER_ID}#0`,
      'turn-1',
      'u2',
      'fold:bg:evt_answer2#0',
      'spawn-group:bg:fold:bg:evt_answer2#0',
      'evt_answer2#0',
    ])
    expect(foldOf(folded).label).toBe('Worked for 12s')
    expect(unique(keysOf(folded))).toBe(true)
  })

  it('keeps the dock after the answer and folds the work once', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
      dock([spawnItemOf({ agentId: 'thr_b', id: 'spawn-b' })]),
    ]

    const folded = foldedOf(rows)
    expect(keysOf(folded)).toEqual([
      `fold:bg:${ANSWER_ID}#0`,
      `spawn-group:bg:fold:bg:${ANSWER_ID}#0`,
      `${ANSWER_ID}#0`,
      'spawn-dock',
    ])
    expect(unique(keysOf(folded))).toBe(true)
  })
})
