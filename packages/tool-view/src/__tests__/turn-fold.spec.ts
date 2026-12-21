import { describe, expect, it } from 'bun:test'

import { callId } from './tool-fixture'
import { ECallState, type ToolCall } from '../tool-runs'
import {
  ETurnClosing,
  ETurnFoldLabel,
  ETurnOpening,
  ETurnPart,
  editStatOf,
  filesChangedOf,
  isUnsettledCall,
  turnFoldLabelText,
  turnFoldSpanOf,
  type EditStat,
  type FoldCall,
  type TurnPart,
} from '../turn-fold'

const at = (second: number): string => new Date(Date.UTC(2026, 10, 29, 10, 0, second)).toISOString()

const work = (
  second: number,
  extra: {
    stopped?: boolean
    unsettled?: boolean
    edits?: EditStat[]
    calls?: FoldCall[]
    endedAt?: string
  } = {},
): TurnPart => ({
  kind: ETurnPart.Work,
  startedAt: at(second),
  ...(extra.endedAt === undefined ? {} : { endedAt: extra.endedAt }),
  stopped: extra.stopped ?? false,
  unsettled: extra.unsettled ?? false,
  edits: extra.edits ?? [],
  calls: extra.calls ?? [],
})

const message = (
  second: number,
  extra: { streaming?: boolean; stopped?: boolean; text?: string } = {},
): TurnPart => ({
  kind: ETurnPart.Message,
  at: at(second),
  text: extra.text ?? 'done',
  streaming: extra.streaming ?? false,
  stopped: extra.stopped ?? false,
})

const images = (second: number): TurnPart => ({ kind: ETurnPart.Images, at: at(second) })

const endedParts: TurnPart[] = [work(5), message(10), work(15), message(20), work(25), message(170)]

const spanOf = (
  parts: TurnPart[],
  options: {
    running?: boolean
    opening?: ETurnOpening
    closing?: ETurnClosing
  } = {},
) =>
  turnFoldSpanOf({
    parts,
    running: options.running ?? false,
    opening: options.opening ?? ETurnOpening.Prompt,
    closing: options.closing ?? ETurnClosing.End,
  })

describe('turnFoldSpanOf body selection', () => {
  it('folds every part before the final answer', () => {
    expect(spanOf(endedParts)).toMatchObject({ bodyLength: 5, shownWhenFolded: [] })
  })

  it('does not fold while the turn runs', () => {
    expect(spanOf(endedParts, { running: true })).toBeNull()
  })

  it('does not fold when the turn ends on work that did not stop', () => {
    expect(spanOf([message(5), work(10)])).toBeNull()
  })

  it('does not fold while the answer streams', () => {
    expect(spanOf([work(5), message(8), message(10, { streaming: true })])).toBeNull()
  })

  it('does not fold a streaming part inside the body', () => {
    expect(spanOf([message(5, { streaming: true }), work(10), message(15)])).toBeNull()
  })

  it('does not fold unsettled work', () => {
    expect(spanOf([work(5, { unsettled: true }), message(8), message(10)])).toBeNull()
  })

  it('does not fold a reply with no work before it', () => {
    expect(spanOf([message(5)])).toBeNull()
    expect(spanOf([])).toBeNull()
  })

  it('does not fold a body that holds no work part', () => {
    expect(spanOf([images(2), message(10)])).toBeNull()
  })

  it('does not fold a turn whose last part is images', () => {
    expect(spanOf([work(5), images(10)])).toBeNull()
  })

  it('leaves a turn open when the fold would hide one part', () => {
    expect(spanOf([work(5), message(10)])).toBeNull()
    expect(spanOf([work(5), images(8), message(10)])).toBeNull()
  })

  it('folds once two parts would hide', () => {
    expect(spanOf([work(5), images(8), work(9), message(10)])).toMatchObject({
      bodyLength: 3,
      shownWhenFolded: [1],
    })
  })
})

describe('turnFoldSpanOf stopped turns', () => {
  it('folds a stopped answer and labels it stopped', () => {
    const span = spanOf([work(5), work(8), message(10, { stopped: true })])

    expect(span).toMatchObject({ bodyLength: 2, label: ETurnFoldLabel.Stopped })
  })

  it('labels a turn that was stopped, resumed and then answered as worked', () => {
    const span = spanOf([work(5, { stopped: true }), work(8), message(10)])

    expect(span).toMatchObject({ label: ETurnFoldLabel.Worked })
  })

  it('labels a resumed turn with a stopped intermediate message as worked', () => {
    const span = spanOf([message(5, { stopped: true }), work(10), message(15)])

    expect(span).toMatchObject({ label: ETurnFoldLabel.Worked })
  })

  it('folds a turn that ends on stopped work with the whole turn in the body', () => {
    const span = spanOf([work(5), message(10), work(15, { stopped: true })])

    expect(span).toMatchObject({
      label: ETurnFoldLabel.Stopped,
      bodyLength: 3,
      endsOnStoppedWork: true,
    })
  })

  it('does not set endsOnStoppedWork for a stopped answer', () => {
    expect(spanOf([work(5), work(8), message(10, { stopped: true })])?.endsOnStoppedWork).toBe(
      false,
    )
  })

  it('still blocks a stopped turn with unsettled work', () => {
    expect(spanOf([work(5, { unsettled: true }), work(8, { stopped: true })])).toBeNull()
  })
})

describe('turnFoldSpanOf steer and request closings', () => {
  it('folds every part after a steer, including a trailing message', () => {
    const span = spanOf([work(5), message(10), message(15)], { closing: ETurnClosing.Steer })

    expect(span).toMatchObject({ bodyLength: 3 })
  })

  it('folds every part after a request', () => {
    const span = spanOf([work(5), work(10)], { closing: ETurnClosing.Request })

    expect(span).toMatchObject({ bodyLength: 2 })
  })

  it('labels a stopped steer turn stopped', () => {
    const span = spanOf([work(5), work(8, { stopped: true })], { closing: ETurnClosing.Steer })

    expect(span?.label).toBe(ETurnFoldLabel.Stopped)
  })

  it('does not fold a steer turn with a streaming part', () => {
    expect(
      spanOf([work(5), message(10, { streaming: true })], { closing: ETurnClosing.Steer }),
    ).toBeNull()
  })
})

describe('turnFoldSpanOf label', () => {
  it('labels an opening prompt worked', () => {
    expect(spanOf(endedParts)?.label).toBe(ETurnFoldLabel.Worked)
  })

  it('labels a steered opening continued', () => {
    expect(spanOf(endedParts, { opening: ETurnOpening.Steer })?.label).toBe(
      ETurnFoldLabel.Continued,
    )
  })

  it('labels a requested opening continued', () => {
    expect(spanOf(endedParts, { opening: ETurnOpening.Request })?.label).toBe(
      ETurnFoldLabel.Continued,
    )
  })
})

describe('turnFoldSpanOf timing', () => {
  it('spans from the first body start to the answer', () => {
    expect(spanOf(endedParts)).toMatchObject({
      startedAt: at(5),
      endedAt: at(170),
      durationMs: 165_000,
    })
  })

  it('starts at an opening message or images part', () => {
    expect(spanOf([message(3), work(5), message(10)])?.startedAt).toBe(at(3))
    expect(spanOf([work(1), images(2), work(5), message(10)])?.startedAt).toBe(at(1))
  })

  it('ends on the latest body end when there is no answer', () => {
    const parts = [work(5, { endedAt: at(9) }), message(8), work(12, { stopped: true })]

    expect(spanOf(parts)).toMatchObject({ startedAt: at(5), endedAt: at(12), durationMs: 7_000 })
  })

  it('has no duration without timestamps', () => {
    const undated: TurnPart[] = [
      { kind: ETurnPart.Work, stopped: false, unsettled: false, edits: [], calls: [] },
      { kind: ETurnPart.Work, stopped: false, unsettled: false, edits: [], calls: [] },
      { kind: ETurnPart.Message, text: 'done', streaming: false, stopped: false },
    ]

    expect(spanOf(undated)).toEqual({
      label: ETurnFoldLabel.Worked,
      bodyLength: 2,
      shownWhenFolded: [],
      keptCalls: [],
      endsOnStoppedWork: false,
      durationMs: 0,
      files: null,
    })
  })

  it('never has a negative duration', () => {
    expect(spanOf([work(30), work(31), message(10)])?.durationMs).toBe(0)
  })
})

describe('turnFoldSpanOf shownWhenFolded', () => {
  it('keeps the images the model read in view while folded', () => {
    expect(
      spanOf([work(5), images(12), work(15), images(18), message(20)])?.shownWhenFolded,
    ).toEqual([1, 3])
  })

  it('keeps the message right after an image in view as its caption', () => {
    expect(
      spanOf([work(2), images(5), message(6), work(15), message(16), message(20)])?.shownWhenFolded,
    ).toEqual([1, 2])
  })

  it('unions images, captions and retained replies in ascending order', () => {
    const parts = [
      images(2),
      message(3, { text: 'caption' }),
      work(5),
      message(6, { text: 'x'.repeat(130) }),
      work(7),
    ]
    const span = spanOf(parts, { closing: ETurnClosing.Steer })

    expect(span?.shownWhenFolded).toEqual([0, 1, 3])
  })
})

describe('turnFoldSpanOf files', () => {
  it('carries the files changed in the body', () => {
    const edits = [{ path: 'a.ts', added: 4, removed: 1 }]

    expect(spanOf([work(5, { edits }), work(8), message(10)])?.files).toEqual({
      count: 1,
      added: 4,
      removed: 1,
    })
  })
})

describe('turnFoldLabelText', () => {
  it('names the worked and continued spans with their duration', () => {
    expect(turnFoldLabelText({ label: ETurnFoldLabel.Worked, duration: '2 min 5 s' })).toBe(
      'Worked for 2 min 5 s',
    )
    expect(turnFoldLabelText({ label: ETurnFoldLabel.Continued, duration: '1 min' })).toBe(
      'Continued for 1 min',
    )
  })

  it('names a stopped span with its duration', () => {
    expect(turnFoldLabelText({ label: ETurnFoldLabel.Stopped, duration: '30 s' })).toBe(
      'You stopped after 30 s',
    )
  })

  it('drops the duration when it is empty', () => {
    expect(turnFoldLabelText({ label: ETurnFoldLabel.Worked, duration: '' })).toBe('Worked')
    expect(turnFoldLabelText({ label: ETurnFoldLabel.Continued, duration: '' })).toBe('Continued')
    expect(turnFoldLabelText({ label: ETurnFoldLabel.Stopped, duration: '' })).toBe('You stopped')
  })
})

describe('filesChangedOf', () => {
  it('counts distinct paths and sums the lines', () => {
    const edits = [
      { path: 'a.ts', added: 10, removed: 2 },
      { path: 'b.ts', added: 1, removed: 1 },
      { path: 'a.ts', added: 5, removed: 3 },
    ]

    expect(filesChangedOf(edits)).toEqual({ count: 2, added: 16, removed: 6 })
  })

  it('is null with no edits', () => {
    expect(filesChangedOf([])).toBeNull()
  })
})

const callOf = (extra: Partial<ToolCall> & { name: string }): ToolCall => ({
  callId: callId(1),
  input: {},
  output: null,
  modelText: '',
  state: ECallState.Ok,
  note: null,
  at: null,
  settledAt: null,
  attachments: [],
  ...extra,
})

describe('editStatOf', () => {
  it('counts the lines of a settled edit diff', () => {
    const diff = '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,3 @@\n one\n-two\n+2\n+three\n'
    const call = callOf({ name: 'edit', input: { path: 'src/a.ts' }, output: { diff } })

    expect(editStatOf(call)).toEqual({ path: 'src/a.ts', added: 2, removed: 1 })
  })

  it('counts the replacement lines of a failed edit as added', () => {
    const call = callOf({
      name: 'edit',
      input: { path: 'src/a.ts', newString: 'one\ntwo\nthree\n' },
      state: ECallState.Failed,
      note: 'no match',
    })

    expect(editStatOf(call)).toEqual({ path: 'src/a.ts', added: 3, removed: 0 })
  })

  it('ignores the diff of an edit that did not settle ok', () => {
    const diff = '--- a/a.ts\n+++ b/a.ts\n@@ -1,1 +1,1 @@\n-x\n+y\n'
    const call = callOf({
      name: 'edit',
      input: { path: 'a.ts', newString: 'y\nz' },
      output: { diff },
      state: ECallState.Pending,
    })

    expect(editStatOf(call)).toEqual({ path: 'a.ts', added: 2, removed: 0 })
  })

  it('counts the lines of a written file', () => {
    const call = callOf({
      name: 'write',
      input: { path: 'new.ts', content: 'a\nb\nc\nd\n' },
      output: {},
    })

    expect(editStatOf(call)).toEqual({ path: 'new.ts', added: 4, removed: 0 })
  })

  it('reads the path from file_path', () => {
    const call = callOf({ name: 'write', input: { file_path: 'x.ts', content: 'a' } })

    expect(editStatOf(call)).toEqual({ path: 'x.ts', added: 1, removed: 0 })
  })

  it('counts an edit with no diff and no replacement as zero lines', () => {
    const call = callOf({ name: 'edit', input: { path: 'a.ts' } })

    expect(editStatOf(call)).toEqual({ path: 'a.ts', added: 0, removed: 0 })
  })

  it('is null for a tool that does not change files', () => {
    expect(editStatOf(callOf({ name: 'bash', input: { path: 'a.ts' } }))).toBeNull()
  })

  it('is null for an edit without a path', () => {
    expect(editStatOf(callOf({ name: 'edit', input: { newString: 'x' } }))).toBeNull()
  })
})

describe('isUnsettledCall', () => {
  it('is true while a call is pending or awaits approval', () => {
    expect(isUnsettledCall(callOf({ name: 'bash', state: ECallState.Pending }))).toBe(true)
    expect(isUnsettledCall(callOf({ name: 'bash', state: ECallState.AwaitingApproval }))).toBe(true)
  })

  it('is false once a call settled in any way', () => {
    for (const state of [ECallState.Ok, ECallState.Failed, ECallState.Denied]) {
      expect(isUnsettledCall(callOf({ name: 'bash', state }))).toBe(false)
    }
  })
})
