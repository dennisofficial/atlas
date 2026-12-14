import { describe, expect, it } from 'bun:test'

import {
  ECallState,
  EEntryKind,
  type ToolCall,
  type ToolRun,
  workSummaryOf,
} from '@dltech/atlas-client/transcript'

import {
  EMessageAuthor,
  ERowKind,
  ENoticeTone,
  type MessageRow,
  type NoticeRow,
  type ThreadRow,
  type WorkItem,
  type WorkRow,
} from '../rows'
import { foldedRowsOf, foldHidingRowOf } from '../turn-folds'
import { stepsOf } from '../work-rows'

const NONE: ReadonlySet<string> = new Set()

const stamp = (seconds: number): string =>
  new Date(Date.parse('2026-11-08T20:00:00.000Z') + seconds * 1000).toISOString()

const call = (overrides: Partial<ToolCall> & { name: string }): ToolCall => ({
  callId: `call_${overrides.name}` as ToolCall['callId'],
  input: {},
  output: 'ok',
  modelText: '',
  state: ECallState.Ok,
  note: null,
  at: stamp(0),
  settledAt: stamp(1),
  attachments: [],
  ...overrides,
})

const editCall = (path: string, newString: string): ToolCall =>
  call({ name: 'edit', input: { path, newString }, callId: `call_${path}` as ToolCall['callId'] })

const toolsItem = (calls: ToolCall[]): WorkItem => ({
  kind: EEntryKind.ToolsRan,
  id: `run-${calls[0]?.callId}`,
  run: { key: 'run', openedBy: calls[0]?.callId, calls } as ToolRun,
  streaming: false,
})

const thoughtItem = (stopped = false): WorkItem => ({
  kind: EEntryKind.ModelThought,
  id: 'thought',
  text: 'hmm',
  streaming: false,
  stopped,
})

const work = (
  id: string,
  startedAt: number,
  items: WorkItem[] = [toolsItem([call({ name: 'read' })])],
  running = false,
): WorkRow => ({
  kind: ERowKind.Work,
  id: `work:${id}`,
  items,
  summary: workSummaryOf(stepsOf(items)),
  running,
  durationMs: undefined,
  startedAt: stamp(startedAt),
  endedAt: stamp(startedAt + 1),
})

const message = (
  id: string,
  at: number,
  overrides: Partial<MessageRow> = {},
  author = EMessageAuthor.Atlas,
): MessageRow => ({
  kind: ERowKind.Message,
  id,
  author,
  at: stamp(at),
  text: id,
  streaming: false,
  steer: false,
  attachments: [],
  ...overrides,
})

const you = (id: string): MessageRow => message(id, 0, {}, EMessageAuthor.You)

const steer = (id: string, at: number): MessageRow =>
  message(id, at, { steer: true }, EMessageAuthor.You)

const notice = (id: string, request = false): NoticeRow => ({
  kind: ERowKind.Notice,
  id,
  at: undefined,
  title: id,
  body: '',
  tone: ENoticeTone.Quiet,
  ...(request ? { request: true as const } : {}),
})

const idsOf = (rows: readonly ThreadRow[]) => rows.map((row) => row.id)

const labelOf = (rows: readonly ThreadRow[], id: string): string => {
  const row = rows.find((entry) => entry.id === id)
  if (row?.kind !== ERowKind.Fold) throw new Error(`no fold ${id}`)
  return row.label
}

const turn = (): ThreadRow[] => [
  you('u1'),
  work('a', 1),
  message('mid', 5),
  work('b', 6),
  message('answer', 252),
]

describe('foldedRowsOf', () => {
  it('folds an ended turn to the divider and the answer', () => {
    const rows = foldedRowsOf({ rows: turn(), running: false, openFolds: NONE })
    expect(idsOf(rows)).toEqual(['u1', 'fold:answer', 'answer'])
    expect(rows[1]).toMatchObject({
      kind: ERowKind.Fold,
      open: false,
      label: 'Worked for 4m 11s',
      files: null,
    })
  })

  it('shows the body between the divider and the answer when the fold is open', () => {
    const rows = foldedRowsOf({
      rows: turn(),
      running: false,
      openFolds: new Set(['fold:answer']),
    })
    expect(idsOf(rows)).toEqual(['u1', 'fold:answer', 'work:a', 'mid', 'work:b', 'answer'])
    expect(rows[1]).toMatchObject({ open: true })
  })

  it('does not fold the turn that is running', () => {
    expect(idsOf(foldedRowsOf({ rows: turn(), running: true, openFolds: NONE }))).toEqual(
      idsOf(turn()),
    )
  })

  it('folds an earlier ended turn while the last one runs', () => {
    const rows = [...turn(), you('u2'), work('c', 300, undefined, true), message('late', 310)]
    expect(idsOf(foldedRowsOf({ rows, running: true, openFolds: NONE }))).toEqual([
      'u1',
      'fold:answer',
      'answer',
      'u2',
      'work:c',
      'late',
    ])
  })

  it('does not fold a turn that ends on work', () => {
    const rows = [you('u1'), message('mid', 2), work('a', 3)]
    expect(idsOf(foldedRowsOf({ rows, running: false, openFolds: NONE }))).toEqual(idsOf(rows))
  })

  it('does not fold a streaming answer but folds a stopped one', () => {
    const streaming = [
      you('u1'),
      work('a', 1),
      work('b', 2),
      message('answer', 5, { streaming: true }),
    ]
    expect(foldedRowsOf({ rows: streaming, running: false, openFolds: NONE })).toEqual(streaming)

    const stopped = [you('u1'), work('a', 1), work('b', 2), message('answer', 5, { stopped: true })]
    const folded = foldedRowsOf({ rows: stopped, running: false, openFolds: NONE })
    expect(idsOf(folded)).toEqual(['u1', 'fold:answer', 'answer'])
    expect(labelOf(folded, 'fold:answer').startsWith('You stopped')).toBe(true)
  })

  it('folds a turn that stopped partway and then answered as Worked', () => {
    const rows = [you('u1'), work('a', 1, [thoughtItem(true)]), work('b', 2), message('answer', 5)]
    const folded = foldedRowsOf({ rows, running: false, openFolds: NONE })
    expect(idsOf(folded)).toEqual(['u1', 'fold:answer', 'answer'])
    expect(labelOf(folded, 'fold:answer')).toBe('Worked for 4s')
  })

  it('does not fold while a call is unsettled', () => {
    const pending = call({ name: 'bash', state: ECallState.Pending })
    const rows = [
      you('u1'),
      work('a', 1, [toolsItem([pending])]),
      work('b', 2),
      message('answer', 5),
    ]
    expect(foldedRowsOf({ rows, running: false, openFolds: NONE })).toEqual(rows)
  })

  it('does not fold a reply with no work before it', () => {
    const rows = [you('u1'), message('answer', 5)]
    expect(foldedRowsOf({ rows, running: false, openFolds: NONE })).toEqual(rows)
  })

  it('renders the turn open when the fold would hide only one part', () => {
    const rows = [you('u1'), work('a', 1), message('answer', 5)]
    expect(foldedRowsOf({ rows, running: false, openFolds: NONE })).toEqual(rows)
  })

  it('keeps an earlier answer folded and unhidden when a report arrives before the next answer', () => {
    const report = message('report', 6, { report: true, caption: 'From explore (map the parser)' })
    const rows = [
      you('u1'),
      work('a1', 1),
      work('a2', 2),
      message('first', 5),
      report,
      work('b1', 7),
      work('b2', 8),
      message('second', 11),
    ]
    expect(idsOf(foldedRowsOf({ rows, running: false, openFolds: NONE }))).toEqual([
      'u1',
      'fold:first',
      'first',
      'report',
      'fold:second',
      'second',
    ])
  })

  it('splits runs at a report message and a notice', () => {
    const report = message('report', 3, { report: true })
    const rows = [
      you('u1'),
      work('a1', 1),
      work('a2', 2),
      message('first', 5),
      report,
      work('b1', 7),
      work('b2', 8),
      message('second', 11),
      notice('n1'),
      work('c1', 13),
      work('c2', 14),
      message('third', 17),
    ]
    expect(idsOf(foldedRowsOf({ rows, running: false, openFolds: NONE }))).toEqual([
      'u1',
      'fold:first',
      'first',
      'report',
      'fold:second',
      'second',
      'n1',
      'fold:third',
      'third',
    ])
  })

  it('counts the files changed by edit calls', () => {
    const items = [
      toolsItem([editCall('a.ts', 'one\ntwo\n'), editCall('b.ts', 'three'), editCall('a.ts', 'x')]),
    ]
    const rows = [you('u1'), work('a', 1, items), work('b', 2), message('answer', 9)]
    expect(foldedRowsOf({ rows, running: false, openFolds: NONE })[1]).toMatchObject({
      kind: ERowKind.Fold,
      files: { count: 2, added: 4, removed: 0 },
    })
  })

  it('keeps images in the folded body', () => {
    const images: ThreadRow = { kind: ERowKind.Images, id: 'images:x', images: [] }
    const rows = [you('u1'), work('a', 1), images, work('b', 5), message('answer', 9)]
    expect(
      idsOf(foldedRowsOf({ rows, running: false, openFolds: new Set(['fold:answer']) })),
    ).toEqual(['u1', 'fold:answer', 'work:a', 'images:x', 'work:b', 'answer'])
  })

  it('keeps images in view while the fold is closed', () => {
    const images: ThreadRow = { kind: ERowKind.Images, id: 'images:x', images: [] }
    const rows = [you('u1'), work('a', 1), images, work('b', 5), message('answer', 9)]
    expect(idsOf(foldedRowsOf({ rows, running: false, openFolds: NONE }))).toEqual([
      'u1',
      'fold:answer',
      'images:x',
      'answer',
    ])
  })

  it('keeps the message right after an image in view as its caption', () => {
    const images: ThreadRow = { kind: ERowKind.Images, id: 'images:x', images: [] }
    const rows = [
      you('u1'),
      work('a', 1),
      images,
      message('caption', 3),
      work('b', 5),
      message('answer', 9),
    ]
    expect(idsOf(foldedRowsOf({ rows, running: false, openFolds: NONE }))).toEqual([
      'u1',
      'fold:answer',
      'images:x',
      'caption',
      'answer',
    ])
  })

  it('labels a stopped turn and keeps its stopped row past the divider', () => {
    const rows = [you('u1'), work('a', 1), message('mid', 2), work('b', 3, [thoughtItem(true)])]
    const folded = foldedRowsOf({ rows, running: false, openFolds: NONE })
    expect(idsOf(folded)).toEqual(['u1', 'fold:work:b', 'work:b'])
    expect(labelOf(folded, 'fold:work:b')).toBe('You stopped after 3s')
  })

  it('splits a steered turn into a Worked run then a Continued run', () => {
    const rows = [
      you('u1'),
      work('a', 1),
      message('mid', 2),
      work('b', 3),
      steer('s', 4),
      work('c', 5),
      message('mid2', 6),
      work('d', 7),
      message('answer', 12),
    ]
    const folded = foldedRowsOf({ rows, running: false, openFolds: NONE })
    expect(idsOf(folded)).toEqual(['u1', 'fold:work:b', 's', 'fold:answer', 'answer'])
    expect(labelOf(folded, 'fold:work:b')).toBe('Worked for 3s')
    expect(labelOf(folded, 'fold:answer')).toBe('Continued for 7s')
  })

  it('opens a run after an answered request as Continued', () => {
    const rows = [
      you('u1'),
      work('a', 1),
      message('mid', 2),
      work('b', 3),
      notice('req', true),
      work('c', 5),
      message('mid2', 6),
      work('d', 7),
      message('answer', 12),
    ]
    const folded = foldedRowsOf({ rows, running: false, openFolds: NONE })
    expect(idsOf(folded)).toEqual(['u1', 'fold:work:b', 'mid', 'req', 'fold:answer', 'answer'])
    expect(labelOf(folded, 'fold:answer')).toBe('Continued for 7s')
  })

  it('keeps a failed call visible while the turn is folded', () => {
    const failed = call({ name: 'bash', state: ECallState.Failed })
    const rows = [
      you('u1'),
      work('a', 1, [toolsItem([failed])]),
      message('mid', 2),
      work('b', 3),
      message('answer', 5),
    ]
    const folded = foldedRowsOf({ rows, running: false, openFolds: NONE })
    expect(idsOf(folded)).toEqual(['u1', 'fold:answer', 'kept:work:a', 'answer'])
    const kept = folded[2]
    expect(kept).toMatchObject({ kind: ERowKind.Work, id: 'kept:work:a' })
    if (kept?.kind !== ERowKind.Work) throw new Error('kept row is not work')
    const item = kept.items[0]
    if (item?.kind !== EEntryKind.ToolsRan) throw new Error('kept row has no tool run')
    expect(item.run.calls.map((entry) => entry.name)).toEqual(['bash'])
  })
})

describe('foldHidingRowOf', () => {
  const rows = [...turn(), you('u2'), work('c', 300), work('d', 310), message('second', 400)]

  it('names the closed fold that hides a row', () => {
    const visible = foldedRowsOf({ rows, running: false, openFolds: NONE })
    expect(foldHidingRowOf({ rows, visible, rowId: 'mid' })).toBe('fold:answer')
    expect(foldHidingRowOf({ rows, visible, rowId: 'work:c' })).toBe('fold:second')
  })

  it('names no fold for a row in view or one the thread lacks', () => {
    const visible = foldedRowsOf({ rows, running: false, openFolds: new Set(['fold:answer']) })
    expect(foldHidingRowOf({ rows, visible, rowId: 'mid' })).toBeUndefined()
    expect(foldHidingRowOf({ rows, visible, rowId: 'answer' })).toBeUndefined()
    expect(foldHidingRowOf({ rows, visible, rowId: 'gone' })).toBeUndefined()
  })
})
