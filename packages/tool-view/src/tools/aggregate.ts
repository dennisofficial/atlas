/**
 * The middle step: classification in, rows out.
 *
 * Deliberately not inside the renderer. Grouping is a decision about MEANING, not about drawing, and
 * keeping it here is what lets a run be measured — how many rows does this transcript actually cost?
 * — without standing up a terminal.
 */

import { settled, type ToolCall } from '../tool-runs'
import { classify } from './classify'
import { imageOf } from './images'
import { EDetail, EToolClass, type Classification } from './kinds'
import {
  cloudMeasureOf,
  cloudSentenceOf,
  cloudTargetAloneOf,
  cloudTargetLineOf,
} from '../format/cloud'
import { toolViewOf } from '../view/tool-view'
import type { ToolView } from '../view/types'

export type Read = {
  call: ToolCall
  reading: Classification
  view: ToolView
}

export type SentenceRead = {
  call?: ToolCall | undefined
  reading: Pick<Classification, 'gather' | 'metric'>
  view?: ToolView | undefined
}

export type Segment =
  | { kind: 'sentence'; key: string; reads: readonly Read[] }
  | { kind: 'alone'; key: string; read: Read; repeats: number }
  | { kind: 'merged'; key: string; reads: readonly Read[] }

/**
 * A named command that happened three times in a row is one fact, not three rows.
 *
 * `Typecheck clean` × 3 is the shape this catches: the agent iterating, every iteration printing the
 * same sentence. Only ADJACENT and only IDENTICAL — two different typecheck results stay two rows,
 * because the second one is news.
 */
const repeats = (segment: Segment | undefined, reading: Classification): boolean =>
  segment !== undefined && segment.kind === 'alone' && segment.read.reading.line === reading.line

/**
 * A failure leaves the sentence.
 *
 * `Read 10 files, listed 2 directories, ran 1 command · 1 failed` reddened thirteen calls to report
 * one, and buried WHICH one behind a click — the counter naming the failure was drawn in the dimmest
 * colour on the line while the twelve calls that had worked were drawn in the loudest. Pulled out,
 * the failed call is its own row in the place it happened: it says its own name, shows its own
 * error, and the sentence beside it goes back to describing work that succeeded.
 */
const isImage = (call: ToolCall, reading: Classification): boolean =>
  reading.detail === EDetail.Image && imageOf(call) !== null

/**
 * A picture shows itself, so it leaves the sentence.
 *
 * Folded into `Read 2 files`, the image sits behind two clicks nobody pays for a picture of
 * something the agent just looked at. The sentence is for output that reads as text; a picture
 * joins the diffs and created files that open without being asked.
 */
const joinsSentence = (call: ToolCall, reading: Classification): boolean =>
  reading.klass === EToolClass.Gathered && !reading.failed && !isImage(call, reading)

/**
 * Two passes at one file, one card.
 *
 * A step that edits the same file twice draws two cards over two diffs of two different versions of
 * the file — the second patch's line numbers already count the first patch. Stacked into one panel
 * with a seam between them they read the way GitHub draws a file's hunks: one file, every place it
 * moved. Only a settled change with a diff to show can join — a dictating edit and an edit from an
 * older transcript without a patch keep their own rows.
 */
const mergeable = (reading: Classification): boolean =>
  reading.klass === EToolClass.Change && reading.detail === EDetail.Diff

const joinsMerged = (open: Segment | undefined, reading: Classification): boolean => {
  if (!mergeable(reading)) return false
  if (open?.kind === 'merged') return open.reads[0]?.reading.line === reading.line
  if (open?.kind === 'alone') {
    return mergeable(open.read.reading) && open.read.reading.line === reading.line
  }
  return false
}

/**
 * A sentence covers a run of ADJACENT gathered calls, and a classified command breaks it.
 *
 * The alternative was tried and is wrong: merging every gathered call of a step into one sentence
 * hoisted to the first of them reads `Read 8 files …` / `Ran the tests`, with the tests ABOVE work
 * that happened before them and, while a turn is live, a settled row sitting under an in-flight one.
 * Aggregation is allowed to summarise; it is not allowed to reorder. So the classification decides
 * the boundary and the boundary is where it actually fell.
 */
export function segmentsOf(args: { calls: readonly ToolCall[]; cwd: string }): Segment[] {
  const segments: Segment[] = []

  for (const call of args.calls) {
    const cwd = call.cwd || args.cwd
    const reading = classify({ call, cwd })
    const view = toolViewOf({ call, cwd })
    const read: Read = { call, reading, view }
    const open = segments.at(-1)

    if (joinsSentence(call, reading)) {
      if (open?.kind === 'sentence') {
        segments[segments.length - 1] = { ...open, reads: [...open.reads, read] }
        continue
      }
      segments.push({ kind: 'sentence', key: call.callId, reads: [read] })
      continue
    }

    if (joinsMerged(open, reading)) {
      if (open?.kind === 'merged') {
        segments[segments.length - 1] = { ...open, reads: [...open.reads, read] }
        continue
      }
      if (open?.kind === 'alone') {
        segments[segments.length - 1] = { kind: 'merged', key: open.key, reads: [open.read, read] }
        continue
      }
    }

    if (reading.klass === EToolClass.Command && repeats(open, reading) && open?.kind === 'alone') {
      segments[segments.length - 1] = { ...open, read, repeats: open.repeats + 1 }
      continue
    }
    segments.push({ kind: 'alone', key: call.callId, read, repeats: 1 })
  }

  return segments.map(alone)
}

/**
 * A group of one is not a group.
 *
 * `Ran 1 command` is strictly worse than the thing it is standing in for — the model already wrote
 * `Wait for the full test suite` on the call, and a sentence that counts to one throws that away and
 * charges a click to get it back. So a lone gathered call is drawn as itself, with its own prose, its
 * own measure and its own detail.
 */
const alone = (segment: Segment): Segment => {
  if (segment.kind !== 'sentence') return segment
  const only = segment.reads.length === 1 ? segment.reads[0] : undefined
  if (only === undefined) return segment
  return { kind: 'alone', key: segment.key, read: only, repeats: 1 }
}

export const sentenceOf = (reads: readonly SentenceRead[]): string =>
  cloudSentenceOf(reads.map((read) => read.view ?? read.reading))

export const measureOfSentence = (reads: readonly SentenceRead[]): string =>
  cloudMeasureOf(reads.map((read) => read.view ?? read.reading))

/**
 * What the run says in one line — the same words its first row draws.
 *
 * `TranscriptEntry.text` is what the peek line and the jump affordance quote back, so it has to be
 * what the reader can see, not a private summary that says something else. Each call knows the
 * directory it ran in, so the path is the one its own row draws.
 */
export function runLabel(calls: readonly ToolCall[]): string {
  const segments = segmentsOf({ calls, cwd: '' })
  const first = segments[0]
  if (first === undefined) return ''
  if (!calls.some(settled)) return WORKING

  if (first.kind === 'alone') {
    const only = first.read
    const target = only.view?.target
    if (target !== undefined) return cloudTargetAloneOf(target) ?? cloudTargetLineOf(target)
    return only.reading.alone ?? only.reading.line
  }
  if (first.kind === 'merged') {
    const head = first.reads[0]
    return head?.view === undefined
      ? (head?.reading.line ?? '')
      : cloudTargetLineOf(head.view.target)
  }

  const done = first.reads.filter((read) => settled(read.call))
  return done.length === 0 ? WORKING : sentenceOf(done)
}

export const WORKING = 'Working…'
