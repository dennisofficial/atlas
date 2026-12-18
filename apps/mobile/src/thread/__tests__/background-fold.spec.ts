import { describe, expect, it } from 'bun:test'

import { EShellTone } from '@dltech/atlas-client/transcript'

import { ERowKind, type ThreadRow } from '../rows'
import { dockRowsOf, groupedSpawnRowsOf } from '../spawn-groups'
import { foldedRowsOf, foldHidingRowOf } from '../turn-folds'
import {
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

const ANSWERS = new Set(['answer', 'again'])

const noOverride = () => undefined

describe('foldedRowsOf keeps a landed card in timeline order', () => {
  it('folds a turn and leaves the card that landed in it where it landed', () => {
    const rows = foldedRowsOf({
      rows: [you('u1'), work('a', 1), work('b', 2), message('answer', 5), settled('s1', 9)],
      running: false,
      openFolds: NONE,
      answerIds: ANSWERS,
    })

    expect(idsOf(rows)).toEqual(['u1', 'fold:work:a', 'answer', 's1'])
    expect(labelOf(rows, 'fold:work:a')).toBe('Worked for 4s')
  })

  it('draws a card that landed after a reply above the turn it woke', () => {
    const rows = foldedRowsOf({
      rows: [
        you('u1'),
        work('a', 1),
        message('answer', 5),
        settled('s1', 9),
        work('c', 11),
        work('d', 12),
        message('again', 20),
      ],
      running: false,
      openFolds: NONE,
      answerIds: ANSWERS,
    })

    expect(idsOf(rows)).toEqual(['u1', 'work:a', 'answer', 's1', 'fold:work:c', 'again'])
    expect(labelOf(rows, 'fold:work:c')).toBe('Worked for 9s')
  })

  it('draws a card that landed after the last reply below that reply', () => {
    const rows = foldedRowsOf({
      rows: [you('u1'), work('a', 1), work('b', 2), message('answer', 5), settled('s1', 9)],
      running: false,
      openFolds: NONE,
      answerIds: ANSWERS,
    })

    expect(idsOf(rows).indexOf('s1')).toBeGreaterThan(idsOf(rows).indexOf('answer'))
    expect(idsOf(rows).at(-1)).toBe('s1')
  })

  it('splits the work of one turn around a card that landed between it', () => {
    const rows = foldedRowsOf({
      rows: [you('u1'), work('a', 1), settled('s1', 3), work('b', 6), message('answer', 9)],
      running: false,
      openFolds: NONE,
      answerIds: ANSWERS,
    })

    expect(idsOf(rows)).toEqual(['u1', 'work:a', 's1', 'work:b', 'answer'])
    expect(rows.some((row) => row.kind === ERowKind.Fold)).toBe(false)
  })

  it('restores the work of the turn around the card when the fold opens', () => {
    const rows = foldedRowsOf({
      rows: [
        you('u1'),
        work('a', 1),
        work('b', 2),
        message('answer', 5),
        settled('s1', 9),
        work('c', 11),
        work('d', 12),
        message('again', 20),
      ],
      running: false,
      openFolds: new Set(['fold:work:a']),
      answerIds: ANSWERS,
    })

    expect(idsOf(rows)).toEqual([
      'u1',
      'fold:work:a',
      'work:a',
      'work:b',
      'answer',
      'fold:work:a:collapse',
      's1',
      'fold:work:c',
      'again',
    ])
  })

  it('names no fold that hides a landed card', () => {
    const rows = [you('u1'), work('a', 1), work('b', 2), message('answer', 5), settled('s1', 9)]
    const visible = foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWERS })

    expect(foldHidingRowOf({ rows, visible, rowId: 's1' })).toBeUndefined()
    expect(foldHidingRowOf({ rows, visible, rowId: 'work:b' })).toBe('fold:work:a')
  })
})

describe('foldedRowsOf keeps a report where it landed', () => {
  it('keeps a sub-agent report after the card it belongs to', () => {
    const rows = foldedRowsOf({
      rows: [
        you('u1'),
        work('a', 1),
        work('b', 2),
        settled('s1', 3),
        subagentReport('note', 'agent-s1'),
        work('c', 6),
        message('answer', 9),
      ],
      running: false,
      openFolds: NONE,
      answerIds: ANSWERS,
    })

    expect(idsOf(rows)).toEqual(['u1', 'work:a', 'work:b', 's1', 'note', 'work:c', 'answer'])
  })

  it('keeps an unmatched report in view between the cards of its turn', () => {
    const rows = foldedRowsOf({
      rows: [
        you('u1'),
        work('a', 1),
        work('b', 2),
        settled('s1', 3),
        subagentReport('note', 'agent-other'),
        work('c', 6),
        message('answer', 9),
      ],
      running: false,
      openFolds: NONE,
      answerIds: ANSWERS,
    })

    expect(idsOf(rows)).toEqual(['u1', 'work:a', 'work:b', 's1', 'note', 'work:c', 'answer'])
  })

  it('keeps a teammate report as its own boundary above the turn it woke', () => {
    const rows = foldedRowsOf({
      rows: [
        you('u1'),
        work('a', 1),
        work('b', 2),
        settled('s1', 3),
        teammateReport('report', 5),
        work('c', 6),
        work('d', 7),
        message('answer', 9),
      ],
      running: false,
      openFolds: NONE,
      answerIds: ANSWERS,
    })

    expect(idsOf(rows)).toEqual(['u1', 'work:a', 'work:b', 's1', 'report', 'fold:work:c', 'answer'])
  })

  it('keeps a cross-session message visible instead of folding it', () => {
    const rows = foldedRowsOf({
      rows: [
        you('u1'),
        work('a', 1),
        work('b', 2),
        message('other', 5, { report: true, senderSessionId: 'ses_other', sender: 'other' }),
        work('c', 6),
        work('d', 7),
        message('answer', 9),
      ],
      running: false,
      openFolds: NONE,
      answerIds: ANSWERS,
    })

    expect(idsOf(rows)).toEqual(['u1', 'work:a', 'work:b', 'other', 'fold:work:c', 'answer'])
  })

  it('leaves a plain notice run unchanged', () => {
    const rows = [you('u1'), notice('n1'), message('answer', 9)]
    const folded = foldedRowsOf({ rows, running: false, openFolds: NONE, answerIds: ANSWERS })

    expect(folded).toEqual(rows)
  })
})

describe('a card pinned while the turn it woke still runs', () => {
  const live = (): ThreadRow[] => [
    you('u1'),
    work('a', 1),
    work('b', 2),
    message('answer', 5),
    settled('s1', 9),
    work('c', 11, undefined, true),
  ]

  it('keeps the card above the running turn and folds nothing', () => {
    const folded = foldedRowsOf({
      rows: live(),
      running: true,
      openFolds: NONE,
      answerIds: ANSWERS,
    })

    expect(idsOf(folded)).toEqual(['u1', 'fold:work:a', 'answer', 's1', 'work:c'])
  })

  it('puts the running turn and the dock under the card', () => {
    const folded = foldedRowsOf({
      rows: live(),
      running: true,
      openFolds: NONE,
      answerIds: ANSWERS,
    })
    const grouped = groupedSpawnRowsOf({ rows: folded, overrideOf: noOverride })
    const docked = dockRowsOf({
      docked: [],
      shells: [
        {
          id: 'sh:watch',
          command: 'bun run watch',
          tone: EShellTone.Running,
          at: '2026-11-08T20:00:30.000Z',
        },
      ],
      overrideOf: noOverride,
    })
    const rows = [...grouped, ...docked]

    expect(rows.map((row) => row.kind)).toEqual([
      ERowKind.Message,
      ERowKind.Fold,
      ERowKind.Message,
      ERowKind.SpawnGroup,
      ERowKind.Work,
      ERowKind.SpawnGroup,
    ])
    expect(memberIdsOf(grouped)).toEqual(['s1'])
    expect(groupOf(grouped).open).toBe(true)
    expect(idsOf(rows).indexOf('work:c')).toBeLessThan(idsOf(rows).indexOf('spawn-group:sh:watch'))
  })
})
