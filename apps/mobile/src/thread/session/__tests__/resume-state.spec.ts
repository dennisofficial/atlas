import { describe, expect, it } from 'bun:test'

import { RESUME_FAILED, resumeFailureNoticeOf, resumePendingOf } from '../resume-state'

describe('resumeFailureNoticeOf', () => {
  it('shows the server refusal reason', () => {
    expect(resumeFailureNoticeOf(new Error('Nothing to resume'))).toBe('Nothing to resume')
  })

  it('falls back to the fixed text without a message', () => {
    expect(resumeFailureNoticeOf(new Error(''))).toBe(RESUME_FAILED)
    expect(resumeFailureNoticeOf('boom')).toBe(RESUME_FAILED)
  })
})

describe('resumePendingOf', () => {
  it('is pending while a request is in flight or queued', () => {
    expect(resumePendingOf({ inFlight: true, queued: false })).toBe(true)
    expect(resumePendingOf({ inFlight: false, queued: true })).toBe(true)
    expect(resumePendingOf({ inFlight: false, queued: false })).toBe(false)
  })
})
