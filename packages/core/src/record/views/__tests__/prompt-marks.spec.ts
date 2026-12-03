import { describe, expect, it } from 'bun:test'

import { ECompactionAnchor, EMessageOrigin } from '../../../events/body'
import { toRunId, toThreadId } from '../../../events/ids'
import { EFinishReason } from '../../../stream/chunk'
import { chainEvents } from '../../chain-events'
import type { RecordEvent, RecordEventBody } from '../../event'
import {
  PROMPT_PREVIEW_LIMIT,
  PROMPT_TEXT_LIMIT,
  promptMarkOf,
  type PromptMark,
  stepPromptMarks,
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

const stop: RecordEventBody = { type: 'assistant-said', parts: [], finish: EFinishReason.Stop }

const fold = (bodies: readonly RecordEventBody[]): readonly PromptMark[] =>
  events(bodies).reduce<readonly PromptMark[]>((marks, event) => stepPromptMarks(marks, event), [])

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
      stop,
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

  it('holds the same list when an event carries no prompt', () => {
    const marks = fold([{ type: 'user-said', text: 'one' }])
    const [event] = events([stop])
    expect(event === undefined ? undefined : stepPromptMarks(marks, event)).toBe(marks)
  })
})
