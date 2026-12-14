import { describe, expect, it } from 'bun:test'

import { ECallState, EEntryKind, type TranscriptEntry } from '@dltech/atlas-client/transcript'

import { foldedRowsOf, turnFoldOf, type TurnFold } from '../turn-folds'
import {
  call,
  operatorSaid,
  request,
  said,
  thought,
  timed,
  tools,
  turnEnded,
} from './turn-folds-fixtures'

const REPLY =
  'The store now settles unchanged entries onto their previous identity, so the transcript stops re-rendering every row it did not touch and the fold keeps the reply the run ended on.'

type Row = { key: string; entry?: TranscriptEntry; fold?: TurnFold; open?: boolean }

const foldOf = (args: {
  entries: readonly TranscriptEntry[]
  before?: TranscriptEntry | undefined
  after?: TranscriptEntry | undefined
  running?: boolean
  turnDurationMs?: number
}): TurnFold | null =>
  turnFoldOf({
    entries: args.entries,
    before: args.before,
    after: args.after,
    running: args.running ?? false,
    ...(args.turnDurationMs === undefined ? {} : { turnDurationMs: args.turnDurationMs }),
  })

const grouped = (
  rows: readonly TranscriptEntry[],
  opts: { running?: boolean; openFolds?: ReadonlySet<string> } = {},
): readonly Row[] =>
  foldedRowsOf<Row>({
    rows: rows.map((entry) => ({ key: entry.key, entry })),
    entryOf: (row) => row.entry,
    rowOf: (entry) => ({ key: entry.key, entry }),
    running: opts.running ?? false,
    openFolds: opts.openFolds ?? new Set<string>(),
    foldRowOf: (fold, open) => ({ key: fold.id, fold, open }),
  })

describe('a stopped turn', () => {
  const entries = [
    thought('t1'),
    tools('x1', [call({ id: 'c1', name: 'read' })]),
    said('m1', 'Reading the rest.'),
    thought('t2', { interrupted: true }),
    tools('x2', [call({ id: 'c2', name: 'read' })]),
  ]

  it('folds behind the stopped label, timed by the turn when the calls carry no clock', () => {
    const fold = foldOf({
      entries,
      after: turnEnded({ interrupted: true }),
      turnDurationMs: 12_000,
    })

    expect(fold?.label).toBe('You stopped after 12s')
    expect(fold?.span.endsOnStoppedWork).toBe(true)
    expect(fold?.rows).toEqual([])
  })

  it('reads its own span when the calls are stamped', () => {
    const stamped = [
      thought('t1'),
      tools('x1', [timed('c1', 0, 5)]),
      said('m1'),
      thought('t2', { interrupted: true }),
      tools('x2', [timed('c2', 20, 28)]),
    ]
    const fold = foldOf({
      entries: stamped,
      after: turnEnded({ interrupted: true }),
      turnDurationMs: 12_000,
    })

    expect(fold?.label).toBe('You stopped after 28s')
  })

  it('leaves a single work group open rather than behind a fold', () => {
    const one = [thought('t1'), tools('x1', [call({ id: 'c1', name: 'read' })])]

    expect(foldOf({ entries: one, after: turnEnded() })).toBeNull()
  })
})

describe('a steered turn', () => {
  const first = [
    thought('t1'),
    tools('x1', [call({ id: 'c1', name: 'read' })]),
    said('m1'),
    tools('x2', [call({ id: 'c2', name: 'read' })]),
    said('m2', REPLY),
  ]
  const second = [
    thought('t3'),
    tools('x3', [call({ id: 'c3', name: 'read' })]),
    said('m3'),
    tools('x4', [call({ id: 'c4', name: 'read' })]),
    said('m4'),
  ]

  it('splits the run into Worked then Continued', () => {
    const rows = grouped([
      operatorSaid('u1'),
      ...first,
      operatorSaid('u2', { steer: true }),
      ...second,
      turnEnded(),
    ])

    const folds = rows.flatMap((row) => (row.fold === undefined ? [] : [row.fold]))

    expect(folds.map((fold) => fold.label.split(' for')[0])).toEqual(['Worked', 'Continued'])
  })

  it('keeps the reply the run ended on in front of the steer', () => {
    const fold = foldOf({
      entries: first,
      before: operatorSaid('u1'),
      after: operatorSaid('u2', { steer: true }),
    })

    expect(fold?.rows.map((row) => row.key)).toEqual(['m2'])
  })
})

describe('an answered request', () => {
  it('opens the run after it as Continued', () => {
    const entries = [
      thought('t1'),
      tools('x1', [call({ id: 'c1', name: 'read' })]),
      said('m1'),
      tools('x2', [call({ id: 'c2', name: 'read' })]),
      said('m2'),
    ]
    const fold = foldOf({ entries, before: request('r1'), after: turnEnded() })

    expect(fold?.label.split(' for')[0]).toBe('Continued')
    expect(fold?.rows.map((row) => row.key)).toEqual(['m2'])
  })
})

describe('a failed call', () => {
  const entries = [
    thought('t1'),
    tools('x1', [call({ id: 'c1', name: 'edit', state: ECallState.Failed })]),
    said('m1'),
    tools('x2', [call({ id: 'c2', name: 'read' })]),
    said('m2'),
  ]

  it('survives the fold, drawn as the call that failed', () => {
    const fold = foldOf({ entries, after: turnEnded() })
    const first = fold?.rows[0]

    expect(fold?.rows.map((row) => row.key)).toEqual(['kept:c1', 'm2'])
    expect(first?.kind === EEntryKind.ToolsRan && first.run.calls.map((kept) => kept.name)).toEqual(
      ['edit'],
    )
  })

  it('stays out of the fold once a later call of the same name succeeds', () => {
    const recovered = [
      thought('t1'),
      tools('x1', [call({ id: 'c1', name: 'edit', state: ECallState.Failed })]),
      said('m1'),
      tools('x2', [call({ id: 'c2', name: 'edit' })]),
      said('m2'),
    ]
    const fold = foldOf({ entries: recovered, after: turnEnded() })

    expect(fold?.rows.map((row) => row.key)).toEqual(['m2'])
  })
})

describe('a running turn', () => {
  it('never folds', () => {
    const entries = [
      thought('t1'),
      tools('x1', [call({ id: 'c1', name: 'read' })]),
      said('m1'),
      tools('x2', [call({ id: 'c2', name: 'read' })]),
      said('m2'),
    ]

    expect(foldOf({ entries, running: true })).toBeNull()
    const rows = grouped(entries, { running: true })

    expect(rows.map((row) => row.key)).toEqual(['t1', 'x1', 'm1', 'x2', 'm2'])
  })
})

describe('the rows to mount', () => {
  const entries = [
    operatorSaid('u1'),
    thought('t1'),
    tools('x1', [call({ id: 'c1', name: 'read' })]),
    said('m1'),
    tools('x2', [call({ id: 'c2', name: 'read' })]),
    said('m2'),
    turnEnded(),
  ]

  it('puts one fold header in place of the run, then the answer', () => {
    const rows = grouped(entries)

    expect(rows.map((row) => row.key)).toEqual(['u1', 'fold:m2', 'm2', 'turn-1'])
    expect(rows[1]?.fold?.span.bodyLength).toBe(3)
  })

  it('keeps the divider and the turn-ended footer where they were', () => {
    const rows = grouped(entries)
    const fold = rows[1]

    expect(fold?.fold === undefined).toBe(false)
    expect(rows[0]?.entry?.kind).toBe(EEntryKind.OperatorSaid)
    expect(rows.at(-1)?.entry?.kind).toBe(EEntryKind.TurnEnded)
  })

  it('draws the fold row as a fold', () => {
    const fold = foldOf({ entries: entries.slice(1, -1), before: entries[0], after: turnEnded() })
    const row = grouped(entries)[1]

    expect(row?.fold?.span.label).toBe(fold?.span.label)
    expect(row?.fold?.span.bodyLength).toBe(3)
    expect(row?.fold?.span.shownWhenFolded).toEqual([])
    expect(row?.entry).toBeUndefined()
  })

  it('leaves a transcript with no work untouched', () => {
    const rows = grouped([operatorSaid('u1'), said('m1'), turnEnded()])

    expect(rows.map((row) => row.key)).toEqual(['u1', 'm1', 'turn-1'])
  })

  it('leaves a run of one part open, exactly as it is today', () => {
    const rows = grouped([operatorSaid('u1'), thought('t1'), turnEnded()])

    expect(rows.map((row) => row.key)).toEqual(['u1', 't1', 'turn-1'])
    expect(rows[1]?.entry?.kind).toBe(EEntryKind.ModelThought)
  })

  it('keeps the header above the whole run once it is opened', () => {
    const rows = grouped(entries, { openFolds: new Set(['fold:m2']) })

    expect(rows.map((row) => row.key)).toEqual([
      'u1',
      'fold:m2',
      't1',
      'x1',
      'm1',
      'x2',
      'm2',
      'turn-1',
    ])
    expect(rows[1]?.open).toBe(true)
  })
})
