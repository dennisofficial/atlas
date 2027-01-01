import { describe, expect, it } from 'bun:test'

import { decisionOptionsOf, sessionToOpenOf } from '..'

const linkOf = (sessionId: string) => ({ sessionId, title: sessionId })

const sessions = { worked: linkOf('worker'), asked: linkOf('asker'), found: linkOf('finder') }

const decision = {
  question: 'Keep the old column?',
  options: ['Keep it', 'Drop it', 'Ask later'],
  recommended: 'Drop it',
  why: 'Nothing reads it.',
  askedAt: '2026-12-30T10:00:00.000Z',
  askedBy: 'asker',
  answer: null,
}

describe('the session of an item', () => {
  it('is the one that asked while its question is open', () => {
    expect(sessionToOpenOf({ sessions, decision })).toBe('asker')
  })

  it('is the one that worked once the question is answered', () => {
    const answer = { option: 'Keep it', text: null, at: '2026-12-31T10:00:00.000Z' }
    expect(sessionToOpenOf({ sessions, decision: { ...decision, answer } })).toBe('worker')
  })

  it('is the one that worked when nothing was asked', () => {
    expect(sessionToOpenOf({ sessions: { ...sessions, asked: null }, decision: null })).toBe(
      'worker',
    )
  })

  it('falls back when the asking session is gone', () => {
    expect(sessionToOpenOf({ sessions: { ...sessions, asked: null }, decision })).toBe('worker')
  })
})

describe('the options of a decision', () => {
  it('lists the recommended one first and keeps the order of the others', () => {
    expect(decisionOptionsOf(decision)).toEqual(['Drop it', 'Keep it', 'Ask later'])
    expect(decision.options).toEqual(['Keep it', 'Drop it', 'Ask later'])
  })
})
