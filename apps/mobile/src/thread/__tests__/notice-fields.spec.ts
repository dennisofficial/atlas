import { describe, expect, it } from 'bun:test'

import {
  EAuthor,
  EEntryKind,
  type OperatorRequestEntry,
  type SandboxWakeEntry,
} from '@dltech/atlas-client/transcript'
import { ESandboxWakeState } from '@dltech/atlas-core'

import { ENoticeTone, noticeFieldsOf } from '../notice-fields'

const requestOf = (extra: Partial<OperatorRequestEntry> = {}): OperatorRequestEntry => ({
  kind: EEntryKind.OperatorRequest,
  author: EAuthor.Model,
  key: 'e1',
  text: 'asked the operator: Paste the login code',
  callId: 'call_1',
  prompt: 'Paste the login code',
  state: 'pending',
  ...extra,
})

describe('noticeFieldsOf for an operator request', () => {
  it('stays off the transcript while the request is pending', () => {
    expect(noticeFieldsOf(requestOf())).toBeNull()
  })

  it('turns a delivered answer into a quiet notice', () => {
    expect(noticeFieldsOf(requestOf({ state: 'delivered' }))).toEqual({
      title: 'The operator answered',
      body: 'Paste the login code',
      tone: ENoticeTone.Quiet,
    })
  })

  it('turns a failed delivery into a failed notice carrying the reason', () => {
    expect(noticeFieldsOf(requestOf({ state: 'failed', reason: 'the shell is gone' }))).toEqual({
      title: "Could not deliver the operator's value",
      body: 'the shell is gone',
      tone: ENoticeTone.Failed,
    })
  })

  it('says the session stopped waiting when the request was abandoned', () => {
    expect(noticeFieldsOf(requestOf({ state: 'abandoned' }))).toMatchObject({
      title: 'The session stopped waiting for your answer',
      tone: ENoticeTone.Quiet,
    })
  })
})

const wakeOf = (extra: Partial<SandboxWakeEntry> = {}): SandboxWakeEntry => ({
  kind: EEntryKind.SandboxWake,
  author: EAuthor.Model,
  key: 'w1',
  text: 'Waking sandbox…',
  state: ESandboxWakeState.Waking,
  provider: 'agent37',
  startedAt: '2026-11-30T10:00:00.000Z',
  durationMs: undefined,
  reason: undefined,
  report: undefined,
  ...extra,
})

describe('noticeFieldsOf for a sandbox wake', () => {
  it('shows a working row while the wake runs', () => {
    expect(noticeFieldsOf(wakeOf())).toEqual({
      title: 'Waking sandbox…',
      body: '',
      tone: ENoticeTone.Quiet,
      working: true,
    })
  })

  it('shows an ok row once the sandbox woke', () => {
    expect(
      noticeFieldsOf(
        wakeOf({
          text: 'Woke sandbox in 89 s',
          state: ESandboxWakeState.Ready,
          durationMs: 89_000,
        }),
      ),
    ).toEqual({ title: 'Woke sandbox in 89 s', body: '', tone: ENoticeTone.Ok })
  })

  it('carries the reason and a copyable report when the wake failed', () => {
    expect(
      noticeFieldsOf(
        wakeOf({
          text: 'Sandbox wake failed',
          state: ESandboxWakeState.Failed,
          reason: 'timed out',
          report: 'session s1',
        }),
      ),
    ).toEqual({
      title: 'Sandbox wake failed',
      body: 'timed out\n\nsession s1',
      tone: ENoticeTone.Failed,
      copyText: 'session s1',
    })
  })

  it('marks an interrupted wake as attention', () => {
    expect(
      noticeFieldsOf(
        wakeOf({ text: 'Sandbox wake interrupted', state: ESandboxWakeState.Interrupted }),
      ),
    ).toMatchObject({ tone: ENoticeTone.Attention })
  })
})
