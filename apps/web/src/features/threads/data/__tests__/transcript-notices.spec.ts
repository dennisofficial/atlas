import { describe, expect, it } from 'bun:test'

import { EOomScope, ESandboxWakeStage, ESandboxWakeState } from '@dltech/atlas-core'

import {
  EEntryKind,
  EAuthor,
  type PrEventEntry,
  type SandboxWakeEntry,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { ENoticeAction, ENoticeTone, ETranscriptKind } from '../transcript-kind'
import { noticeItemOf, prNoticeItemOf } from '../transcript-notices'

const prEntry = (over: Partial<PrEventEntry> & { key: string }): PrEventEntry => ({
  kind: EEntryKind.PrEvent,
  author: EAuthor.Model,
  text: `PR #42: bot commented — ${over.key}`,
  body: `body of ${over.key}`,
  failed: false,
  repo: 'github.com/owner/repo',
  prNumber: 42,
  ...over,
})

describe('noticeItemOf', () => {
  it('maps a failed shell ending with empty output to a failed notice with a note', () => {
    const entry: TranscriptEntry = {
      kind: EEntryKind.BackgroundShellEnded,
      author: EAuthor.Model,
      key: 'evt_1',
      text: 'build exited 1',
      shellId: 'sh_1',
      output: '',
      failed: true,
    }

    expect(noticeItemOf(entry)).toEqual({
      kind: ETranscriptKind.Notice,
      id: 'evt_1',
      title: 'build exited 1',
      body: '',
      emptyNote: 'printed nothing',
      tone: ENoticeTone.Failed,
    })
  })

  it('renders a model fallback as an attention notice naming the role', () => {
    const entry: TranscriptEntry = {
      kind: EEntryKind.ModelFellBack,
      author: EAuthor.Model,
      key: 'evt_2',
      text: 'builder is running on Claude Opus 5',
      content: "GPT-5 can't run because OpenAI isn't connected, so it uses the main agent's model.",
    }

    expect(noticeItemOf(entry)).toEqual({
      kind: ETranscriptKind.Notice,
      id: 'evt_2',
      title: 'builder is running on Claude Opus 5',
      body: "GPT-5 can't run because OpenAI isn't connected, so it uses the main agent's model.",
      tone: ENoticeTone.Attention,
    })
  })

  it('keeps the first line of a sandbox notice as the title and the rest as the body', () => {
    const entry: TranscriptEntry = {
      kind: EEntryKind.SandboxNotice,
      author: EAuthor.Model,
      key: 'evt_3',
      text: 'Workspace setup did not finish cleanly.\n\nworkspace setup script failed: boom',
      failed: true,
    }

    expect(noticeItemOf(entry)).toMatchObject({
      title: 'Workspace setup did not finish cleanly.',
      body: 'workspace setup script failed: boom',
      tone: ENoticeTone.Attention,
    })
  })

  it('prefixes a system notice and keeps it quiet', () => {
    const entry: TranscriptEntry = {
      kind: EEntryKind.SystemNotice,
      author: EAuthor.Model,
      key: 'evt_2',
      text: 'nudge',
      content: 'look',
    }

    expect(noticeItemOf(entry)).toMatchObject({
      title: 'Atlas noticed — nudge',
      body: 'look',
      tone: ENoticeTone.Quiet,
    })
  })

  it('renders the pending rotation as a quiet line', () => {
    const entry: TranscriptEntry = {
      kind: EEntryKind.RotationPending,
      author: EAuthor.Model,
      key: 'evt_4',
      text: 'context will rotate when 2 sub-agents finish',
    }

    expect(noticeItemOf(entry)).toEqual({
      kind: ETranscriptKind.Notice,
      id: 'evt_4',
      title: 'context will rotate when 2 sub-agents finish',
      body: '',
      tone: ENoticeTone.Quiet,
    })
  })

  it('keeps a lone pr-event as a single notice', () => {
    const entry = prEntry({
      key: 'evt_1',
      text: 'PR #42: dennis commented — hi',
      body: 'hi',
    })

    expect(noticeItemOf(entry)).toEqual({
      kind: ETranscriptKind.Notice,
      id: 'evt_1',
      title: 'PR #42: dennis commented — hi',
      body: 'hi',
      tone: ENoticeTone.Ok,
    })
    expect(prNoticeItemOf([entry])).toEqual(noticeItemOf(entry))
  })

  it('a pod OOM notice carries the change-pod-size action', () => {
    const entry: TranscriptEntry = {
      kind: EEntryKind.PodOom,
      author: EAuthor.Model,
      key: 'evt_4',
      text: "Pod ran out of memory: the kernel killed `turbo run` (commands may use 2.3 GB of the pod's 4 GB)",
      command: 'bunx turbo run typecheck',
      kills: [
        {
          scope: EOomScope.Command,
          command: 'bunx turbo run typecheck',
          processes: 3,
          memory: { commandLimitBytes: 2.3 * 1024 ** 3, podBytes: 4 * 1024 ** 3 },
        },
      ],
    }

    expect(noticeItemOf(entry)).toEqual({
      kind: ETranscriptKind.Notice,
      id: 'evt_4',
      title: entry.text,
      body: 'bunx turbo run typecheck',
      tone: ENoticeTone.Failed,
      action: ENoticeAction.ChangePodSize,
    })
  })

  it('ignores entries the transcript renders elsewhere', () => {
    const entry: TranscriptEntry = {
      kind: EEntryKind.TurnEnded,
      author: EAuthor.Model,
      key: 'evt_3',
      text: '',
      durationMs: 1,
      outputTokens: 1,
      endedAt: 't',
      interrupted: false,
    }

    expect(noticeItemOf(entry)).toBeNull()
  })
})

describe('prNoticeItemOf', () => {
  it('folds consecutive pr-events into one group keyed by the first entry', () => {
    const entries = [
      prEntry({ key: 'evt_1' }),
      prEntry({ key: 'evt_2' }),
      prEntry({ key: 'evt_3' }),
    ]

    expect(prNoticeItemOf(entries)).toEqual({
      kind: ETranscriptKind.Notice,
      id: 'evt_1',
      title: 'PR #42: 3 updates',
      body: '',
      tone: ENoticeTone.Ok,
      contexts: [
        {
          id: 'evt_1',
          label: 'PR #42: bot commented — evt_1',
          content: 'body of evt_1',
          superseded: false,
          removed: false,
        },
        {
          id: 'evt_2',
          label: 'PR #42: bot commented — evt_2',
          content: 'body of evt_2',
          superseded: false,
          removed: false,
        },
        {
          id: 'evt_3',
          label: 'PR #42: bot commented — evt_3',
          content: 'body of evt_3',
          superseded: false,
          removed: false,
        },
      ],
    })
  })

  it('turns the group failed and counts what needs attention when a member failed', () => {
    const item = prNoticeItemOf([
      prEntry({ key: 'evt_1' }),
      prEntry({ key: 'evt_2', failed: true }),
      prEntry({ key: 'evt_3' }),
    ])

    expect(item?.title).toBe('PR #42: 3 updates, 1 needs attention')
    expect(item?.tone).toBe(ENoticeTone.Failed)
    expect(item?.contexts?.map((context) => context.note)).toEqual([undefined, 'failed', undefined])
  })

  it('pluralizes the attention count', () => {
    const item = prNoticeItemOf([
      prEntry({ key: 'evt_1', failed: true }),
      prEntry({ key: 'evt_2', failed: true }),
    ])

    expect(item?.title).toBe('PR #42: 2 updates, 2 need attention')
  })
})

const wakeEntry = (over: Partial<SandboxWakeEntry>): SandboxWakeEntry => ({
  kind: EEntryKind.SandboxWake,
  author: EAuthor.Model,
  key: 'evt_wake',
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
  ...over,
})

describe('noticeItemOf for a sandbox wake', () => {
  it('carries the wake so the row view decides its copy at render', () => {
    const entry = wakeEntry({})
    const item = noticeItemOf(entry)
    expect(item).toMatchObject({ title: 'Waking sandbox…', body: '', tone: ENoticeTone.Quiet })
    expect(item?.wake).toBe(entry)
    expect(item).not.toHaveProperty('wakeStartedAt')
  })

  it('shows an ok row with the duration once ready', () => {
    const item = noticeItemOf(
      wakeEntry({
        text: 'Woke sandbox in 89 s',
        state: ESandboxWakeState.Ready,
        durationMs: 89_000,
      }),
    )
    expect(item).toMatchObject({ title: 'Woke sandbox in 89 s', tone: ENoticeTone.Ok, body: '' })
    expect(item).not.toHaveProperty('working')
  })

  it('offers a copy of the report on failure and keeps the record reason off the body', () => {
    const item = noticeItemOf(
      wakeEntry({
        text: 'Sandbox wake failed',
        state: ESandboxWakeState.Failed,
        reason: 'timed out',
        report: 'session s1',
      }),
    )
    expect(item).toMatchObject({
      title: 'Sandbox wake failed',
      body: '',
      tone: ENoticeTone.Failed,
      copy: { label: 'Copy report', text: 'session s1' },
    })
  })

  it('marks an interrupted wake as attention', () => {
    expect(
      noticeItemOf(
        wakeEntry({ text: 'Sandbox wake interrupted', state: ESandboxWakeState.Interrupted }),
      ),
    ).toMatchObject({ tone: ENoticeTone.Attention })
  })
})
