import { describe, expect, it } from 'bun:test'

import {
  ANSWER_POSTING_TEXT,
  ANSWER_SENT_TEXT,
  EAnswerProgress,
  answerProgressLabelOf,
  answerProgressTextOf,
  answerReceiptOf,
  answerWaitTextOf,
} from '../answer-progress'
import { parkedOf, stamp } from './fold-fixture'

const postedOf = (n: number, extra: Record<string, unknown> = {}) =>
  stamp(n, {
    type: 'input-posted',
    inboxId: 10 + n,
    kind: 'operator-answer',
    postedAt: `2026-12-05T17:3${n}:00.000Z`,
    callId: 'call_1',
    ...extra,
  })

describe('answerReceiptOf', () => {
  it('is null before the host records an answer', () => {
    expect(answerReceiptOf({ events: [parkedOf(1)], callId: 'call_1' })).toBeNull()
  })

  it('names the first recorded answer for the call', () => {
    const receipt = answerReceiptOf({
      events: [parkedOf(1), postedOf(2), postedOf(3)],
      callId: 'call_1',
    })

    expect(receipt).toEqual({ inboxId: 12, postedAt: '2026-12-05T17:32:00.000Z' })
  })

  it('ignores answers for another call and other input kinds', () => {
    const receipt = answerReceiptOf({
      events: [parkedOf(1), postedOf(2, { callId: 'call_2' }), postedOf(3, { kind: 'message' })],
      callId: 'call_1',
    })

    expect(receipt).toBeNull()
  })
})

describe('answerWaitTextOf', () => {
  it('names the sandbox wake while the sandbox wakes', () => {
    expect(answerWaitTextOf({ sandboxWaking: true })).toBe(
      'Answer received. Waiting for the sandbox to wake.',
    )
  })
})

describe('answerProgressTextOf', () => {
  it('gives one sentence per phase', () => {
    const textOf = (progress: EAnswerProgress) =>
      answerProgressTextOf({ progress, sandboxWaking: false })

    expect(textOf(EAnswerProgress.Posting)).toBe(ANSWER_POSTING_TEXT)
    expect(textOf(EAnswerProgress.Sent)).toBe(ANSWER_SENT_TEXT)
    expect(textOf(EAnswerProgress.Received)).toBe(answerWaitTextOf({ sandboxWaking: false }))
  })

  it('names the sandbox wake only once the answer is received', () => {
    expect(answerProgressTextOf({ progress: EAnswerProgress.Sent, sandboxWaking: true })).toBe(
      ANSWER_SENT_TEXT,
    )
    expect(answerProgressTextOf({ progress: EAnswerProgress.Received, sandboxWaking: true })).toBe(
      'Answer received. Waiting for the sandbox to wake.',
    )
  })
})

describe('answerProgressLabelOf', () => {
  it('gives a short button label per phase', () => {
    expect(answerProgressLabelOf(EAnswerProgress.Posting)).toBe('Sending…')
    expect(answerProgressLabelOf(EAnswerProgress.Sent)).toBe('Sent')
    expect(answerProgressLabelOf(EAnswerProgress.Received)).toBe('Received')
  })
})
