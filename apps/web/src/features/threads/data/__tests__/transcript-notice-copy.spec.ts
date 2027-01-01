import { describe, expect, it } from 'bun:test'

import {
  EAuthor,
  EEntryKind,
  EMcpTaskEndingTone,
  type McpTaskEndedEntry,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'
import { EOomScope } from '@dltech/atlas-core'

import { ENoticeAction, ENoticeTone, ETranscriptKind } from '../transcript-kind'
import { noticeItemOf, type NoticeItem } from '../transcript-notices'

const shared = { author: EAuthor.Model, key: 'evt_1', text: 'the title' } as const
const shell = { ...shared, shellId: 'sh_1', output: 'the output' } as const
const service = { ...shared, serviceId: 'svc_1', output: 'the output' } as const

const mcpTask = (over: Partial<McpTaskEndedEntry>): McpTaskEndedEntry => ({
  ...shared,
  kind: EEntryKind.McpTaskEnded,
  server: 'server',
  tool: 'tool',
  toolCallId: 'call_1',
  tone: EMcpTaskEndingTone.Ok,
  output: 'the output',
  opens: true,
  failed: false,
  ...over,
})

type Case = [
  name: string,
  entry: TranscriptEntry,
  fields: Partial<NoticeItem> & { tone: ENoticeTone },
]

const CASES: readonly Case[] = [
  [
    'a clean shell ending',
    { ...shell, kind: EEntryKind.BackgroundShellEnded, failed: false },
    {
      body: 'the output',
      emptyNote: 'printed nothing',
      tone: ENoticeTone.Ok,
      shellEnded: true,
    },
  ],
  [
    'a failed shell ending',
    { ...shell, kind: EEntryKind.BackgroundShellEnded, failed: true },
    { body: 'the output', emptyNote: 'printed nothing', tone: ENoticeTone.Failed },
  ],
  [
    'a clean service ending',
    { ...service, kind: EEntryKind.ServiceEnded, failed: false },
    { body: 'the output', emptyNote: 'printed nothing', tone: ENoticeTone.Ok },
  ],
  [
    'a failed service ending',
    { ...service, kind: EEntryKind.ServiceEnded, failed: true },
    { body: 'the output', emptyNote: 'printed nothing', tone: ENoticeTone.Failed },
  ],
  [
    'a shell that waits for input',
    { ...shell, kind: EEntryKind.BackgroundShellAwaitingInput },
    { body: 'the output', emptyNote: 'printed nothing', tone: ENoticeTone.Failed },
  ],
  [
    'a shell that matched',
    { ...shell, kind: EEntryKind.BackgroundShellMatched },
    { body: 'the output', emptyNote: 'matched nothing', tone: ENoticeTone.Ok },
  ],
  [
    'a shell that still runs',
    { ...shell, kind: EEntryKind.BackgroundShellStillRunning },
    { body: 'the output', emptyNote: 'printed nothing', tone: ENoticeTone.Ok },
  ],
  ['an MCP task that finished', mcpTask({}), { body: 'the output', tone: ENoticeTone.Ok }],
  [
    'an MCP task that failed',
    mcpTask({ tone: EMcpTaskEndingTone.Failed }),
    { body: 'the output', tone: ENoticeTone.Failed },
  ],
  [
    'an MCP task that was canceled',
    mcpTask({ tone: EMcpTaskEndingTone.Quiet }),
    { body: 'the output', tone: ENoticeTone.Quiet },
  ],
  [
    'an MCP task Atlas lost',
    mcpTask({ tone: EMcpTaskEndingTone.Attention }),
    { body: 'the output', tone: ENoticeTone.Attention },
  ],
  ['an MCP task that does not open', mcpTask({ opens: false }), { tone: ENoticeTone.Ok }],
  [
    'an automatic summary',
    {
      ...shared,
      kind: EEntryKind.HistoryCompacted,
      text: '## Plan',
      compactedEntries: 3,
      automatic: true,
    },
    {
      title: 'Context above summarized automatically',
      body: '## Plan',
      markdown: true,
      tone: ENoticeTone.Quiet,
    },
  ],
  [
    'a manual summary',
    { ...shared, kind: EEntryKind.HistoryCompacted, text: '## Plan', compactedEntries: 3 },
    {
      title: 'Context above summarized',
      body: '## Plan',
      markdown: true,
      tone: ENoticeTone.Quiet,
    },
  ],
  [
    'a system notice',
    { ...shared, kind: EEntryKind.SystemNotice, content: 'the content' },
    { title: 'Atlas noticed — the title', body: 'the content', tone: ENoticeTone.Quiet },
  ],
  [
    'a pod that ran out of memory in no known command',
    {
      ...shared,
      kind: EEntryKind.PodOom,
      command: undefined,
      kills: [
        {
          scope: EOomScope.Pod,
          processes: 1,
          memory: { commandLimitBytes: 1, podBytes: 2 },
        },
      ],
    },
    { tone: ENoticeTone.Failed, action: ENoticeAction.ChangePodSize },
  ],
  ['an operator input', { ...shared, kind: EEntryKind.OperatorInput }, { tone: ENoticeTone.Quiet }],
  [
    'a pending rotation',
    { ...shared, kind: EEntryKind.RotationPending },
    { tone: ENoticeTone.Quiet },
  ],
  [
    'a sandbox notice of one paragraph',
    { ...shared, kind: EEntryKind.SandboxNotice, failed: false },
    { tone: ENoticeTone.Quiet },
  ],
  [
    'a failed sandbox notice of three paragraphs',
    { ...shared, kind: EEntryKind.SandboxNotice, text: 'first\n\nsecond\n\nthird', failed: true },
    { title: 'first', body: 'second\n\nthird', tone: ENoticeTone.Attention },
  ],
  [
    'a system context',
    {
      ...shared,
      kind: EEntryKind.SystemContext,
      items: [
        { key: 'ctx_1', label: 'label', content: 'content', superseded: true, removed: false },
      ],
    },
    {
      tone: ENoticeTone.Quiet,
      contexts: [
        { id: 'ctx_1', label: 'label', content: 'content', superseded: true, removed: false },
      ],
    },
  ],
  [
    'a failed pull request event',
    {
      ...shared,
      kind: EEntryKind.PrEvent,
      body: 'the body',
      failed: true,
      repo: 'owner/repo',
      prNumber: 1,
    },
    { body: 'the body', tone: ENoticeTone.Failed },
  ],
]

describe('the web notice of a transcript entry', () => {
  it.each([...CASES])('shows %s', (_name, entry, fields) => {
    expect(noticeItemOf(entry)).toStrictEqual({
      kind: ETranscriptKind.Notice,
      id: 'evt_1',
      title: 'the title',
      body: '',
      ...fields,
    })
  })

  it('leaves the entries that have a row of their own to that row', () => {
    const agent = {
      ...shared,
      caption: 'caption',
      agentId: 'ag_1',
      agentType: 'explore',
      report: 'the report',
      attachments: [],
    }
    const entries: readonly TranscriptEntry[] = [
      { ...agent, kind: EEntryKind.AgentEnded, failed: false },
      { ...agent, kind: EEntryKind.AgentReported },
      { ...shared, kind: EEntryKind.TldrWritten, anchorSeq: 1, throughSeq: 2 },
      {
        ...shared,
        kind: EEntryKind.OperatorRequest,
        callId: 'call_1',
        prompt: 'the prompt',
        state: 'delivered',
      },
    ]

    expect(entries.map(noticeItemOf)).toEqual([null, null, null, null])
  })
})
