import { describe, expect, it } from 'bun:test'

import { EStopCause, hasUnconsumedArchiveStop, stopCauseOf, type InboxEntry } from '../inbox'

const entry = (over: Partial<InboxEntry>): InboxEntry => ({
  sessionId: 's-1',
  inboxId: 1,
  kind: 'stop',
  payload: '{}',
  postedAt: '2026-12-10T00:00:00.000Z',
  consumedSeq: null,
  threadId: null,
  senderSessionId: null,
  ...over,
})

describe('stopCauseOf', () => {
  it('reads an operator stop from an empty payload', () => {
    expect(stopCauseOf(entry({}))).toBe(EStopCause.Operator)
  })

  it('reads an archive stop from its cause', () => {
    expect(stopCauseOf(entry({ payload: '{"cause":"archive"}' }))).toBe(EStopCause.Archive)
  })

  it('falls back to operator on unreadable JSON', () => {
    expect(stopCauseOf(entry({ payload: 'not json' }))).toBe(EStopCause.Operator)
  })

  it('treats a non-stop entry as an operator cause', () => {
    expect(stopCauseOf(entry({ kind: 'message' }))).toBe(EStopCause.Operator)
  })
})

describe('hasUnconsumedArchiveStop', () => {
  it('is true only for an unconsumed archive stop', () => {
    expect(hasUnconsumedArchiveStop([entry({ payload: '{"cause":"archive"}' })])).toBe(true)
    expect(
      hasUnconsumedArchiveStop([entry({ payload: '{"cause":"archive"}', consumedSeq: 3 })]),
    ).toBe(false)
    expect(hasUnconsumedArchiveStop([entry({})])).toBe(false)
    expect(hasUnconsumedArchiveStop([])).toBe(false)
  })
})
