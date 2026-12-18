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
  it('keeps a report in the timeline where it landed instead of swallowing it into a card', () => {
    const rows = [
      entry(thought('t1')),
      entry(reported('r1', 'thr_a')),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
    ]

    const folded = foldedOf(rows)

    expect(keysOf(folded)).toEqual(['t1', 'r1', 'spawn-group:thr_a', `${ANSWER_ID}#0`])
    expect(unique(keysOf(folded))).toBe(true)
  })

  it('keeps a report from another agent in place between two work segments', () => {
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
      't2',
      'x2',
      'spawn-group:thr_a',
      `${ANSWER_ID}#0`,
    ])
    expect(unique(keysOf(folded))).toBe(true)
  })

  it('keeps a report from a teammate visible after the answer', () => {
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

    expect(keysOf(foldedOf(rows))).toEqual(['t1', 'spawn-group:thr_a', 'end-1', `${ANSWER_ID}#0`])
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

  it('keeps a report visible when it carries attachments', () => {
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
    expect(keysOf(folded)).toEqual(['r1', 'spawn-group:thr_a', `${ANSWER_ID}#0`])
    expect(unique(keysOf(folded))).toBe(true)
  })

  it('puts a late card below the reply and its footer', () => {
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
      'spawn-group:thr_a',
      `${ANSWER_ID}#0`,
      'turn-1',
      'spawn-group:thr_b',
    ])
    expect(unique(keysOf(folded))).toBe(true)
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
      entry(said(`evt_answer2#0`)),
    ]

    const folded = foldedOf(rows)

    expect(keysOf(folded)).toEqual([
      'fold:t1',
      `${ANSWER_ID}#0`,
      'turn-1',
      'u2',
      't2',
      'spawn-group:thr_a',
      'evt_answer2#0',
    ])
    expect(foldOf(folded).label).toBe('Worked for 12s')
    expect(unique(keysOf(folded))).toBe(true)
  })

  it('keeps the dock last and the card above it', () => {
    const rows = [
      entry(thought('t1')),
      card([spawnItemOf()]),
      entry(said(`${ANSWER_ID}#0`)),
      dock([spawnItemOf({ agentId: 'thr_b', id: 'spawn-b' })]),
    ]

    const folded = foldedOf(rows)

    expect(keysOf(folded)).toEqual(['t1', 'spawn-group:thr_a', `${ANSWER_ID}#0`, 'spawn-dock'])
    expect(unique(keysOf(folded))).toBe(true)
  })
})
