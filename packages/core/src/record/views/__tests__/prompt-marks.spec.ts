import { describe, expect, it } from 'bun:test'

import fc from 'fast-check'

import { ECompactionAnchor, EMessageOrigin } from '../../../events/body'
import { toRunId, toThreadId } from '../../../events/ids'
import { EFinishReason } from '../../../stream/chunk'
import { chainEvents } from '../../chain-events'
import type { RecordEvent, RecordEventBody } from '../../event'
import { EMPTY_VISIBILITY, stepVisibility, transcriptWithin, visibleEvents } from '../../visibility'
import {
  EMPTY_PROMPT_FOLD,
  PROMPT_PREVIEW_LIMIT,
  PROMPT_TEXT_LIMIT,
  promptMarkOf,
  type PromptMark,
  stepPromptMarks,
  shownPromptMarks,
  visiblePromptMarks,
} from '../prompt-marks'

const NOW = '2026-11-03T12:00:00.000Z'

const events = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  chainEvents({
    threadId: toThreadId('t'),
    runId: toRunId('r'),
    epoch: 1,
    at: NOW,
    bodies,
  })

const fold = (bodies: readonly RecordEventBody[]): readonly PromptMark[] =>
  visiblePromptMarks(events(bodies).reduce(stepPromptMarks, EMPTY_PROMPT_FOLD))

const scriptOf = (steps: readonly number[]): RecordEventBody[] => {
  const bodies: RecordEventBody[] = []
  for (const step of steps) {
    const head = bodies.length
    if (step % 5 === 4 && head > 1) {
      bodies.push({ type: 'history-rewound', toSeq: 1 + (step % head) })
      continue
    }
    if (step % 7 === 6 && head > 1) {
      const fromSeq = 1 + (step % head)
      bodies.push({
        type: 'history-summarised',
        fromSeq,
        throughSeq: Math.min(head, fromSeq + (step % 3)),
        anchor: ECompactionAnchor.Prefix,
        summary: 'span',
      })
      continue
    }
    bodies.push({ type: 'user-said', text: `p${head + 1}` })
  }
  return bodies
}

describe('prompt marks', () => {
  it('takes the event id, seq, preview and text of an operator message', () => {
    const [said] = events([{ type: 'user-said', text: '  fix\n the   tests ' }])
    const mark = said === undefined ? undefined : promptMarkOf(said)
    expect(mark?.key).toBe(said === undefined ? undefined : `${said.id}`)
    expect(mark?.seq).toBe(1)
    expect(mark?.preview).toBe('fix the tests')
    expect(mark?.text).toBe('  fix\n the   tests ')
  })

  it('skips a message another agent said', () => {
    const [said] = events([{ type: 'user-said', text: 'peer', via: EMessageOrigin.PeerAgent }])
    expect(said === undefined ? 'missing' : promptMarkOf(said)).toBeUndefined()
  })

  it('skips a message with no words in it', () => {
    expect(fold([{ type: 'user-said', text: ' \n\t ' }])).toEqual([])
  })

  it('caps the text and the preview it carries', () => {
    const long = `${'a'.repeat(PROMPT_TEXT_LIMIT + 50)} b`
    const marks = fold([{ type: 'user-said', text: long }])
    expect(marks[0]?.text).toHaveLength(PROMPT_TEXT_LIMIT)
    expect(marks[0]?.preview).toHaveLength(PROMPT_PREVIEW_LIMIT)
  })

  it('keeps every operator message of the thread in order', () => {
    const marks = fold([
      { type: 'user-said', text: 'one' },
      { type: 'assistant-said', parts: [], finish: EFinishReason.Stop },
      { type: 'user-said', text: 'two' },
    ])
    expect(marks.map((mark) => [mark.seq, mark.preview])).toEqual([
      [1, 'one'],
      [3, 'two'],
    ])
  })

  it('drops the marks a rewind hides', () => {
    const marks = fold([
      { type: 'user-said', text: 'one' },
      { type: 'user-said', text: 'two' },
      { type: 'user-said', text: 'three' },
      { type: 'history-rewound', toSeq: 1 },
    ])
    expect(marks.map((mark) => mark.preview)).toEqual(['one'])
  })

  it('drops the marks a summary hides', () => {
    const marks = fold([
      { type: 'user-said', text: 'one' },
      { type: 'user-said', text: 'two' },
      { type: 'user-said', text: 'three' },
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 2,
        anchor: ECompactionAnchor.Prefix,
        summary: 'both',
      },
    ])
    expect(marks.map((mark) => mark.preview)).toEqual(['three'])
  })

  it('restores the marks a summary hid when a rewind undoes the summary', () => {
    const marks = fold([
      { type: 'user-said', text: 'one' },
      { type: 'user-said', text: 'two' },
      { type: 'user-said', text: 'three' },
      {
        type: 'history-summarised',
        fromSeq: 1,
        throughSeq: 2,
        anchor: ECompactionAnchor.Prefix,
        summary: 'both',
      },
      { type: 'history-rewound', toSeq: 3 },
    ])
    expect(marks.map((mark) => mark.preview)).toEqual(['one', 'two', 'three'])
  })

  it('gives the agent the operator messages it reads, whatever the rewinds and summaries', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 99 }), { maxLength: 24 }), (steps) => {
        const sequence = events(scriptOf(steps))
        const marks = visiblePromptMarks(sequence.reduce(stepPromptMarks, EMPTY_PROMPT_FOLD))
        const visible = visibleEvents(sequence).flatMap((event) => promptMarkOf(event) ?? [])
        expect(marks).toEqual(visible)
      }),
    )
  })

  it('gives the transcript every operator message that survives a rewind', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 99 }), { maxLength: 24 }), (steps) => {
        const sequence = events(scriptOf(steps))
        const marks = shownPromptMarks(sequence.reduce(stepPromptMarks, EMPTY_PROMPT_FOLD))
        const state = sequence.reduce(stepVisibility, EMPTY_VISIBILITY)
        const shown = transcriptWithin({ state, events: sequence }).flatMap(
          (event) => promptMarkOf(event) ?? [],
        )
        expect(marks).toEqual(shown)
      }),
    )
  })

  it('holds the same fold when an event carries no prompt and no visibility change', () => {
    const held = events([{ type: 'user-said', text: 'one' }]).reduce(
      stepPromptMarks,
      EMPTY_PROMPT_FOLD,
    )
    const [event] = events([{ type: 'assistant-said', parts: [], finish: EFinishReason.Stop }])
    expect(event === undefined ? undefined : stepPromptMarks(held, event)).toBe(held)
  })
})
