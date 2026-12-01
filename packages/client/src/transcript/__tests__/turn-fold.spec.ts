import { describe, expect, it } from 'bun:test'

import { callId } from './tool-fixture'
import { ECallState, type ToolCall } from '../tool-runs'
import {
  ETurnPart,
  editStatOf,
  filesChangedOf,
  isUnsettledCall,
  turnFoldSpanOf,
  type EditStat,
  type TurnPart,
} from '../turn-fold'

const at = (second: number): string => new Date(Date.UTC(2026, 10, 29, 10, 0, second)).toISOString()

const work = (
  second: number,
  extra: { stopped?: boolean; unsettled?: boolean; edits?: EditStat[] } = {},
): TurnPart => ({
  kind: ETurnPart.Work,
  startedAt: at(second),
  stopped: extra.stopped ?? false,
  unsettled: extra.unsettled ?? false,
  edits: extra.edits ?? [],
})

const message = (
  second: number,
  extra: { streaming?: boolean; stopped?: boolean } = {},
): TurnPart => ({
  kind: ETurnPart.Message,
  at: at(second),
  streaming: extra.streaming ?? false,
  stopped: extra.stopped ?? false,
})

const endedParts: TurnPart[] = [work(5), message(10), work(15), message(20), work(25), message(170)]

const spanOf = (parts: TurnPart[], running = false) => turnFoldSpanOf({ parts, running })

describe('turnFoldSpanOf', () => {
  it('folds every part before the final answer', () => {
    expect(spanOf(endedParts)?.bodyLength).toBe(5)
  })

  it('spans from the first body start to the answer', () => {
    expect(spanOf(endedParts)).toMatchObject({
      startedAt: at(5),
      endedAt: at(170),
      durationMs: 165_000,
    })
  })

  it('starts at an opening message or images part', () => {
    const images: TurnPart = { kind: ETurnPart.Images, at: at(2) }

    expect(spanOf([message(3), message(10)])?.startedAt).toBe(at(3))
    expect(spanOf([images, message(10)])?.startedAt).toBe(at(2))
  })

  it('has no duration without timestamps', () => {
    const undated: TurnPart[] = [
      { kind: ETurnPart.Work, stopped: false, unsettled: false, edits: [] },
      { kind: ETurnPart.Message, streaming: false, stopped: false },
    ]

    expect(spanOf(undated)).toEqual({
      bodyLength: 1,
      shownWhenFolded: [],
      durationMs: 0,
      files: null,
    })
  })

  it('keeps the images the model read in view while folded', () => {
    const images: TurnPart = { kind: ETurnPart.Images, at: at(12) }

    expect(spanOf([work(5), images, work(15), images, message(20)])?.shownWhenFolded).toEqual([
      1, 3,
    ])
  })

  it('keeps the message right after an image in view as its caption', () => {
    const images: TurnPart = { kind: ETurnPart.Images, at: at(12) }

    expect(
      spanOf([message(2), work(5), images, message(13), work(15), message(16), message(20)])
        ?.shownWhenFolded,
    ).toEqual([2, 3])
  })

  it('never has a negative duration', () => {
    expect(spanOf([work(30), message(10)])?.durationMs).toBe(0)
  })

  it('does not fold while the turn runs', () => {
    expect(spanOf(endedParts, true)).toBeNull()
  })

  it('does not fold when the turn ends on work', () => {
    expect(spanOf([message(5), work(10)])).toBeNull()
  })

  it('does not fold while the answer streams', () => {
    expect(spanOf([work(5), message(10, { streaming: true })])).toBeNull()
  })

  it('does not fold a stopped answer', () => {
    expect(spanOf([work(5), message(10, { stopped: true })])).toBeNull()
  })

  it('does not fold a stopped intermediate message', () => {
    expect(spanOf([message(5, { stopped: true }), work(10), message(15)])).toBeNull()
  })

  it('does not fold a streaming intermediate message', () => {
    expect(spanOf([message(5, { streaming: true }), work(10), message(15)])).toBeNull()
  })

  it('does not fold stopped work', () => {
    expect(spanOf([work(5, { stopped: true }), message(10)])).toBeNull()
  })

  it('does not fold unsettled work', () => {
    expect(spanOf([work(5, { unsettled: true }), message(10)])).toBeNull()
  })

  it('does not fold a reply with no work before it', () => {
    expect(spanOf([message(5)])).toBeNull()
    expect(spanOf([])).toBeNull()
  })

  it('carries the files changed in the body', () => {
    const edits = [{ path: 'a.ts', added: 4, removed: 1 }]

    expect(spanOf([work(5, { edits }), message(10)])?.files).toEqual({
      count: 1,
      added: 4,
      removed: 1,
    })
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
