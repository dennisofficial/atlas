import { describe, expect, it } from 'bun:test'

import { ERowKind, type ThreadRow } from '../rows'
import { foldedRowsOf, foldHidingRowOf } from '../turn-folds'
import {
  ANSWER,
  NONE,
  groupOf,
  idsOf,
  labelOf,
  memberIdsOf,
  message,
  notice,
  settled,
  subagentReport,
  teammateReport,
  work,
  you,
} from './fold-fixtures'

const images = (id: string): ThreadRow => ({ kind: ERowKind.Images, id, images: [] })

const backgroundTurn = (): ThreadRow[] => [
  you('u1'),
  work('a', 1),
  settled('s1', 3),
  subagentReport('note', 'agent-s1'),
  work('b', 6),
  message('answer', 252),
]

describe('foldedRowsOf around background cards', () => {
  it('folds work, a matched report and settled cards into one summary and one card above the answer', () => {
    const rows = foldedRowsOf({
      rows: backgroundTurn(),
      running: false,
      openFolds: NONE,
      answerIds: ANSWER,
    })

    expect(idsOf(rows)).toEqual(['u1', 'fold:work:a', 'spawn-group:agent-s1@answer', 'answer'])
    expect(labelOf(rows, 'fold:work:a')).toBe('Worked for 4m 11s')
    expect(memberIdsOf(rows)).toEqual(['s1'])
  })

  it('restores the work, cards and reports in order when the fold opens', () => {
    const rows = foldedRowsOf({
      rows: backgroundTurn(),
      running: false,
      openFolds: new Set(['fold:work:a']),
      answerIds: ANSWER,
    })

    expect(idsOf(rows)).toEqual([
      'u1',
      'fold:work:a',
      'work:a',
      's1',
      'note',
      'work:b',
      'answer',
      'fold:work:a:collapse',
    ])
    expect(rows.some((row) => row.kind === ERowKind.SpawnGroup)).toBe(false)
  })

  it('keeps a teammate report as a boundary instead of folding it with the cards', () => {
    const rows = foldedRowsOf({
      rows: [
        you('u1'),
        work('a', 1),
        settled('s1', 3),
        teammateReport('report', 5),
        work('b', 6),
        message('answer', 9),
      ],
      running: false,
      openFolds: NONE,
      answerIds: ANSWER,
    })

    expect(idsOf(rows)).toEqual([
      'u1',
      'fold:work:a',
      'spawn-group:agent-s1@s1',
      'report',
      'work:b',
      'answer',
    ])
  })

  it('keeps an unmatched report visible instead of swallowing it into another card run', () => {
    const rows = foldedRowsOf({
      rows: [
        you('u1'),
        work('a', 1),
        settled('s1', 3),
        subagentReport('note', 'agent-other'),
        work('b', 6),
        message('answer', 9),
      ],
      running: false,
      openFolds: NONE,
      answerIds: ANSWER,
    })

    expect(idsOf(rows)).toEqual([
      'u1',
      'fold:work:a',
      'spawn-group:agent-s1@s1',
      'note',
      'work:b',
      'answer',
    ])
  })

  it('keeps a late card in the answered turn and shows it after the answer when open', () => {
    const late: ThreadRow[] = [
      you('u1'),
      work('a', 1),
      settled('s1', 3),
      message('answer', 5),
      settled('s2', 9),
    ]
    const closed = foldedRowsOf({ rows: late, running: false, openFolds: NONE, answerIds: ANSWER })
    expect(idsOf(closed)).toEqual(['u1', 'fold:work:a', 'spawn-group:agent-s1@answer', 'answer'])
    expect(memberIdsOf(closed)).toEqual(['s1', 's2'])

    const open = foldedRowsOf({
      rows: late,
      running: false,
      openFolds: new Set(['fold:work:a']),
      answerIds: ANSWER,
    })
    expect(idsOf(open)).toEqual([
      'u1',
      'fold:work:a',
      'work:a',
      's1',
      'answer',
      's2',
      'fold:work:a:collapse',
    ])
    expect(foldHidingRowOf({ rows: late, visible: closed, rowId: 's2' })).toBe('fold:work:a')
  })

  it('keeps live work in view while a run with settled cards keeps working', () => {
    const rows: ThreadRow[] = [
      you('u1'),
      work('a', 1),
      settled('s1', 3),
      work('b', 6, undefined, true),
    ]
    const folded = foldedRowsOf({ rows, running: true, openFolds: NONE, answerIds: ANSWER })
    expect(idsOf(folded)).toEqual(['u1', 'fold:work:a', 'work:b', 'spawn-group:agent-s1@work:a'])
    expect(memberIdsOf(folded)).toEqual(['s1'])

    const open = foldedRowsOf({
      rows,
      running: true,
      openFolds: new Set(['fold:work:a']),
      answerIds: ANSWER,
    })
    expect(idsOf(open)).toEqual([
      'u1',
      'fold:work:a',
      'work:a',
      's1',
      'work:b',
      'fold:work:a:collapse',
    ])
  })

  it('folds an ended run that has cards but no answer', () => {
    const rows = [you('u1'), work('a', 1), settled('s1', 3), work('b', 6)]
    const folded = foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWER })
    expect(idsOf(folded)).toEqual(['u1', 'fold:work:a', 'spawn-group:agent-s1@work:b'])
  })

  it('keeps the fold it opened while the run lived open when the answer lands', () => {
    const live: ThreadRow[] = [
      you('u1'),
      work('a', 1),
      settled('s1', 3),
      work('b', 6, undefined, true),
    ]
    const answered: ThreadRow[] = [
      you('u1'),
      work('a', 1),
      settled('s1', 3),
      work('b', 6),
      message('answer', 9),
    ]
    const openFolds = new Set(['fold:work:a'])

    const opened = foldedRowsOf({ rows: live, running: true, openFolds, answerIds: ANSWER })
    expect(opened[1]).toMatchObject({ kind: ERowKind.Fold, id: 'fold:work:a', open: true })

    const after = foldedRowsOf({ rows: answered, running: false, openFolds, answerIds: ANSWER })
    expect(after[1]).toMatchObject({ kind: ERowKind.Fold, id: 'fold:work:a', open: true })
    expect(idsOf(after)).toContain('answer')
  })

  it('starts the running work collapsed inside the fold it shows open', () => {
    const rows: ThreadRow[] = [
      you('u1'),
      work('a', 1),
      settled('s1', 3),
      work('b', 6, undefined, true),
    ]

    const open = foldedRowsOf({
      rows,
      running: true,
      openFolds: new Set(['fold:work:a']),
      answerIds: ANSWER,
    })
    expect(open.find((row) => row.kind === ERowKind.Work && row.running)).toMatchObject({
      id: 'work:b',
      startsCollapsed: true,
    })

    const closed = foldedRowsOf({ rows, running: true, openFolds: NONE, answerIds: ANSWER })
    const outside = closed.find((row) => row.kind === ERowKind.Work && row.running)
    if (outside?.kind !== ERowKind.Work) throw new Error('no running work row')
    expect(outside.startsCollapsed).toBeUndefined()
  })

  it('keeps a cross-session message visible instead of folding it', () => {
    const rows: ThreadRow[] = [
      you('u1'),
      work('a', 1),
      settled('s1', 3),
      message('other', 5, { report: true, senderSessionId: 'ses_other', sender: 'other' }),
      work('b', 6),
      message('answer', 9),
    ]
    const folded = foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWER })
    expect(idsOf(folded)).toContain('other')
    expect(idsOf(folded).at(-1)).toBe('answer')
  })
})

describe('foldedRowsOf on a run with cards and no work', () => {
  it('keeps every message and image and puts one settled group before the answer', () => {
    const rows = foldedRowsOf({
      rows: [
        you('u1'),
        images('images:x'),
        settled('s1', 3),
        message('progress', 4),
        settled('s2', 6),
        message('answer', 9),
      ],
      running: false,
      openFolds: NONE,
      answerIds: ANSWER,
    })

    expect(idsOf(rows)).toEqual([
      'u1',
      'images:x',
      'progress',
      'spawn-group:agent-s1@answer',
      'answer',
    ])
    expect(rows.some((row) => row.kind === ERowKind.Fold)).toBe(false)
    expect(memberIdsOf(rows)).toEqual(['s1', 's2'])
    expect(idsOf(rows)).not.toContain('s1')
  })

  it('gathers a card that lands after the answer into the same group', () => {
    const rows = foldedRowsOf({
      rows: [you('u1'), settled('s1', 3), message('answer', 5), settled('s2', 9)],
      running: false,
      openFolds: NONE,
      answerIds: ANSWER,
    })

    expect(idsOf(rows)).toEqual(['u1', 'spawn-group:agent-s1@answer', 'answer'])
    expect(memberIdsOf(rows)).toEqual(['s1', 's2'])
    expect(idsOf(rows).filter((id) => id === 's2')).toEqual([])
  })

  it('leaves a single card without work as one group', () => {
    const rows = foldedRowsOf({
      rows: [you('u1'), settled('s1', 3), message('answer', 9)],
      running: false,
      openFolds: NONE,
      answerIds: ANSWER,
    })

    expect(idsOf(rows)).toEqual(['u1', 'spawn-group:agent-s1@answer', 'answer'])
    expect(groupOf(rows).members).toHaveLength(1)
    expect(rows.some((row) => row.kind === ERowKind.Fold)).toBe(false)
  })

  it('keeps a plain notice run unchanged', () => {
    const rows = [you('u1'), notice('n1'), message('answer', 9)]
    expect(foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWER })).toEqual(rows)
  })

  it('ends an open fold with a control that folds it again', () => {
    const open = foldedRowsOf({
      rows: backgroundTurn(),
      running: false,
      openFolds: new Set(['fold:work:a']),
      answerIds: ANSWER,
    })
    const closed = foldedRowsOf({
      rows: backgroundTurn(),
      running: false,
      openFolds: NONE,
      answerIds: ANSWER,
    })

    expect(open.at(-1)).toMatchObject({
      kind: ERowKind.FoldCollapse,
      id: 'fold:work:a:collapse',
      foldId: 'fold:work:a',
    })
    expect(closed.some((row) => row.kind === ERowKind.FoldCollapse)).toBe(false)
  })
})
