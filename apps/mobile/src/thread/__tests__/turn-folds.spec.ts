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
  type MessageRow,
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

const idsOf = (rows: readonly ThreadRow[]) => rows.map((row) => row.id)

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
      elapsed: '4m 11s',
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

  it('does not fold when the answer is streaming or stopped', () => {
    const streaming = [you('u1'), work('a', 1), message('answer', 5, { streaming: true })]
    const stopped = [you('u1'), work('a', 1), message('answer', 5, { stopped: true })]
    expect(foldedRowsOf({ rows: streaming, running: false, openFolds: NONE })).toEqual(streaming)
    expect(foldedRowsOf({ rows: stopped, running: false, openFolds: NONE })).toEqual(stopped)
  })

  it('does not fold when a thought was stopped', () => {
    const rows = [you('u1'), work('a', 1, [thoughtItem(true)]), message('answer', 5)]
    expect(foldedRowsOf({ rows, running: false, openFolds: NONE })).toEqual(rows)
  })

  it('does not fold while a call is unsettled', () => {
    const pending = call({ name: 'bash', state: ECallState.Pending })
    const rows = [you('u1'), work('a', 1, [toolsItem([pending])]), message('answer', 5)]
    expect(foldedRowsOf({ rows, running: false, openFolds: NONE })).toEqual(rows)
  })

  it('does not fold a reply with no work before it', () => {
    const rows = [you('u1'), message('answer', 5)]
    expect(foldedRowsOf({ rows, running: false, openFolds: NONE })).toEqual(rows)
  })

  it('keeps an earlier answer folded and unhidden when a report arrives before the next answer', () => {
    const report = message('report', 6, { report: true, caption: 'From explore (map the parser)' })
    const rows = [
      you('u1'),
      work('a', 1),
      message('first', 5),
      report,
      work('b', 7),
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
    const notice: ThreadRow = {
      kind: ERowKind.Notice,
      id: 'n1',
      at: undefined,
      title: 't',
      body: '',
      tone: 'info' as never,
    }
    const rows = [
      you('u1'),
      work('a', 1),
      report,
      work('b', 4),
      message('first', 8),
      notice,
      work('c', 10),
      message('second', 14),
    ]
    expect(idsOf(foldedRowsOf({ rows, running: false, openFolds: NONE }))).toEqual([
      'u1',
      'work:a',
      'report',
      'fold:first',
      'first',
      'n1',
      'fold:second',
      'second',
    ])
  })

  it('counts the files changed by edit calls', () => {
    const items = [
      toolsItem([editCall('a.ts', 'one\ntwo\n'), editCall('b.ts', 'three'), editCall('a.ts', 'x')]),
    ]
    const rows = [you('u1'), work('a', 1, items), message('answer', 9)]
    expect(foldedRowsOf({ rows, running: false, openFolds: NONE })[1]).toMatchObject({
      kind: ERowKind.Fold,
      files: { count: 2, added: 4, removed: 0 },
    })
  })

  it('keeps images in the folded body', () => {
    const images: ThreadRow = { kind: ERowKind.Images, id: 'images:x', images: [] }
    const rows = [you('u1'), work('a', 1), images, message('answer', 9)]
    expect(
      idsOf(foldedRowsOf({ rows, running: false, openFolds: new Set(['fold:answer']) })),
    ).toEqual(['u1', 'fold:answer', 'work:a', 'images:x', 'answer'])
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
})

describe('foldHidingRowOf', () => {
  const rows = [...turn(), you('u2'), work('c', 300), message('second', 400)]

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
