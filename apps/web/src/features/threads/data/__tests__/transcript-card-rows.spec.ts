import { describe, expect, it } from 'bun:test'

import { EAuthor, EEntryKind, type TranscriptEntry } from '@dltech/atlas-client/transcript'

import { ENoticeTone, ETranscriptKind } from '../transcript-items'
import { entryRowsOf } from './transcript-entry-rows.fixture'

describe('the row of a sign-in', () => {
  const signIn = {
    kind: EEntryKind.SignIn,
    author: EAuthor.Model,
    key: 'evt_5',
    text: 'Sign in to Linear',
    subject: 'linear',
    title: 'Linear',
    sessionId: 'ses_1',
    url: 'https://linear.app/oauth',
  } as const
  const open = {
    kind: ETranscriptKind.SignIn,
    id: 'evt_5',
    text: 'Sign in to Linear',
    subject: 'linear',
    title: 'Linear',
    sessionId: 'ses_1',
    url: 'https://linear.app/oauth',
  } as const

  it('carries the link while it is open and the result with its reason after', () => {
    const outcome = { result: 'failed', reason: 'refused' } as const
    expect(entryRowsOf({ entries: [signIn] })).toStrictEqual([open])
    expect(entryRowsOf({ entries: [{ ...signIn, ...outcome }] })).toStrictEqual([
      { ...open, ...outcome },
    ])
  })
})

describe('the row of an operator request', () => {
  const request = {
    kind: EEntryKind.OperatorRequest,
    author: EAuthor.Model,
    key: 'evt_6',
    text: 'Asked for a code',
    callId: 'call_1',
    prompt: 'The login code',
    state: 'pending',
  } as const
  const pending = {
    kind: ETranscriptKind.Request,
    id: 'evt_6',
    text: 'Asked for a code',
    callId: 'call_1',
    prompt: 'The login code',
    state: 'pending',
  } as const

  it('carries the prompt while it waits and where the answer went after', () => {
    const answered = {
      state: 'failed',
      shellId: 'sh_1',
      path: '/requests/call_1',
      bytes: 0,
      reason: 'the shell was gone',
    } as const
    expect(entryRowsOf({ entries: [request] })).toStrictEqual([pending])
    expect(entryRowsOf({ entries: [{ ...request, ...answered }] })).toStrictEqual([
      { ...pending, ...answered },
    ])
  })
})

describe('the row of a context rotation', () => {
  const rotated = {
    kind: EEntryKind.Rotated,
    author: EAuthor.Model,
    key: 'evt_7',
    text: 'Context rotated',
    handoff: 'the brief',
  } as const
  const row = {
    kind: ETranscriptKind.Rotation,
    id: 'evt_7',
    text: 'Context rotated',
    handoff: 'the brief',
  } as const

  it('carries the handoff, and the instructions only when there are some', () => {
    const instructions = 'keep the plan'
    expect(entryRowsOf({ entries: [rotated] })).toStrictEqual([row])
    expect(entryRowsOf({ entries: [{ ...rotated, instructions }] })).toStrictEqual([
      { ...row, instructions },
    ])
  })
})

describe('the row of any other entry', () => {
  it('is a notice when the entry has notice copy, and no row when it has none', () => {
    const fellBack: TranscriptEntry = {
      kind: EEntryKind.ModelFellBack,
      author: EAuthor.Model,
      key: 'evt_8',
      text: 'Fell back to Sonnet',
      content: 'overloaded',
    }
    const turnEnded: TranscriptEntry = {
      kind: EEntryKind.TurnEnded,
      author: EAuthor.Model,
      key: 'evt_9',
      text: 'Worked for 3s',
      durationMs: 3000,
      outputTokens: 10,
      endedAt: '2026-12-29T10:00:00.000Z',
      interrupted: false,
    }
    expect(entryRowsOf({ entries: [fellBack, turnEnded] })).toStrictEqual([
      {
        kind: ETranscriptKind.Notice,
        id: 'evt_8',
        title: 'Fell back to Sonnet',
        body: 'overloaded',
        tone: ENoticeTone.Attention,
      },
    ])
  })
})
