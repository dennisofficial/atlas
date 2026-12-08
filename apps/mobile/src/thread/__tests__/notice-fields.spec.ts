import { describe, expect, it } from 'bun:test'

import {
  EAuthor,
  EEntryKind,
  POD_FILES_SAFE,
  POD_START_FAILED_TITLE,
  type OperatorRequestEntry,
  type PodStartFacts,
  type SandboxWakeEntry,
  type TranscriptEntry,
  podStartFailedBodyOf,
} from '@dltech/atlas-client/transcript'
import {
  EPodPowerPhase,
  ESandboxWakeFailure,
  ESandboxWakeStage,
  ESandboxWakeState,
} from '@dltech/atlas-core'
import { ESandboxStatus } from '@dltech/atlas-protocol'

import { ENoticeTone, noticeFieldsOf, type NoticeFields } from '../notice-fields'

const START_MS = Date.parse('2026-11-30T10:00:00.000Z')
const NOW = START_MS + 12_000
const AGENT37_REASON = 'The operation timed out before the instance was ready.'
const NO_POD: PodStartFacts = {
  phase: undefined,
  sandboxReason: undefined,
  agent37Status: undefined,
}

const fieldsOf = (entry: TranscriptEntry): NoticeFields | null =>
  noticeFieldsOf({ entry, now: NOW })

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
    expect(fieldsOf(requestOf())).toBeNull()
  })

  it('turns a delivered answer into a quiet notice', () => {
    expect(fieldsOf(requestOf({ state: 'delivered' }))).toEqual({
      title: 'The operator answered',
      body: 'Paste the login code',
      tone: ENoticeTone.Quiet,
    })
  })

  it('turns a failed delivery into a failed notice carrying the reason', () => {
    expect(fieldsOf(requestOf({ state: 'failed', reason: 'the shell is gone' }))).toEqual({
      title: "Could not deliver the operator's value",
      body: 'the shell is gone',
      tone: ENoticeTone.Failed,
    })
  })

  it('says the session stopped waiting when the request was abandoned', () => {
    expect(fieldsOf(requestOf({ state: 'abandoned' }))).toMatchObject({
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
  stage: ESandboxWakeStage.Wake,
  sleptForMs: undefined,
  durationMs: undefined,
  reason: undefined,
  report: undefined,
  failure: undefined,
  sandboxReason: undefined,
  ...extra,
})

const fieldsWithPodOf = (args: {
  entry: TranscriptEntry
  pod: PodStartFacts
  latest: boolean
}): NoticeFields | null =>
  noticeFieldsOf({ entry: args.entry, now: NOW, pod: args.pod, latest: args.latest })

describe('noticeFieldsOf for a sandbox wake', () => {
  it('shows a working row while the wake runs', () => {
    expect(fieldsOf(wakeOf())).toEqual({
      title: 'Waking sandbox… 12 s',
      body: 'Agent37 reports the pod starting for 12 s.',
      tone: ENoticeTone.Quiet,
      working: true,
    })
  })

  it('shows an ok row once the sandbox woke', () => {
    expect(
      fieldsOf(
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
      fieldsOf(
        wakeOf({
          text: 'Sandbox wake failed',
          state: ESandboxWakeState.Failed,
          reason: 'timed out',
          report: 'session s1',
        }),
      ),
    ).toEqual({
      title: 'Sandbox wake failed',
      body: 'timed out',
      tone: ENoticeTone.Failed,
      copyText: 'session s1',
    })
  })

  it('marks an interrupted wake as attention', () => {
    expect(
      fieldsOf(wakeOf({ text: 'Sandbox wake interrupted', state: ESandboxWakeState.Interrupted })),
    ).toMatchObject({ tone: ENoticeTone.Attention })
  })

  it('says what the panel says when Agent37 gave up, with Retry on the latest row', () => {
    const fields = fieldsWithPodOf({
      entry: wakeOf({ report: 'session s1' }),
      pod: {
        phase: EPodPowerPhase.Failed,
        sandboxReason: AGENT37_REASON,
        agent37Status: ESandboxStatus.Failed,
      },
      latest: true,
    })

    expect(podStartFailedBodyOf(AGENT37_REASON)).toContain(POD_FILES_SAFE)
    expect(fields).toEqual({
      title: POD_START_FAILED_TITLE,
      body: podStartFailedBodyOf(AGENT37_REASON),
      tone: ENoticeTone.Failed,
      copyText: 'session s1',
      retry: true,
      replacePod: true,
    })
  })

  it('offers Retry only on the latest failed row', () => {
    const entry = wakeOf({ state: ESandboxWakeState.Failed, failure: ESandboxWakeFailure.Provider })

    expect(fieldsWithPodOf({ entry, pod: NO_POD, latest: false })?.retry).toBeUndefined()
    expect(fieldsWithPodOf({ entry, pod: NO_POD, latest: true })?.retry).toBe(true)
  })

  it('names Atlas when its own deadline fired', () => {
    expect(
      fieldsWithPodOf({
        entry: wakeOf({
          state: ESandboxWakeState.Failed,
          failure: ESandboxWakeFailure.Deadline,
          durationMs: 300_000,
        }),
        pod: NO_POD,
        latest: true,
      }),
    ).toEqual({
      title: 'Atlas stopped waiting for the pod after 5 min 0 s',
      body: 'Agent37 reports the pod running, but Atlas could not reach it. Send a message or press Start pod to try again.',
      tone: ENoticeTone.Attention,
      retry: true,
      replacePod: true,
    })
  })

  it('shows the Agent37 status and the wait, then says the start is slow', () => {
    expect(
      noticeFieldsOf({ entry: wakeOf(), now: START_MS + 12_000, pod: NO_POD, latest: true }),
    ).toEqual({
      title: 'Waking sandbox… 12 s',
      body: 'Agent37 reports the pod starting for 12 s.',
      tone: ENoticeTone.Quiet,
      working: true,
    })
    expect(
      noticeFieldsOf({
        entry: wakeOf(),
        now: START_MS + 150_000,
        pod: {
          phase: EPodPowerPhase.Starting,
          sandboxReason: undefined,
          agent37Status: ESandboxStatus.Waking,
        },
        latest: true,
      }),
    ).toEqual({
      title: 'Waking sandbox… 2 min 30 s',
      body: 'Agent37 reports the pod waking for 2 min 30 s. This is taking longer than usual.',
      tone: ENoticeTone.Quiet,
      working: true,
      replacePod: true,
    })
  })
})
