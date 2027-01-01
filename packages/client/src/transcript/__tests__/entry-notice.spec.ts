import { describe, expect, it } from 'bun:test'

import { EOomScope } from '@dltech/atlas-core'

import { type EntryNotice, ENoticeTone, entryNoticeOf, noticeToneOfFailed } from '../entry-notice'
import { EMcpTaskEndingTone } from '../mcp-task-ended-line'
import { EAuthor, EEntryKind, type TranscriptEntry } from '../transcript-model'

const shared = { author: EAuthor.Model, key: 'evt_1', text: 'the title' } as const
const shell = { ...shared, shellId: 'sh_1', output: 'the output' } as const
const ended = { ...shell, kind: EEntryKind.BackgroundShellEnded } as const
const service = {
  ...shared,
  kind: EEntryKind.ServiceEnded,
  serviceId: 'svc_1',
  output: 'the output',
} as const
const mcpTask = {
  ...shared,
  kind: EEntryKind.McpTaskEnded,
  server: 'server',
  tool: 'tool',
  toolCallId: 'call_1',
  output: 'the output',
  opens: true,
  failed: false,
} as const
const summary = { ...shared, kind: EEntryKind.HistoryCompacted, compactedEntries: 3 } as const
const oom = {
  ...shared,
  kind: EEntryKind.PodOom,
  kills: [
    { scope: EOomScope.Pod, processes: 1, memory: { commandLimitBytes: 1, podBytes: 2 } },
  ] as const,
} as const
const setup = { ...shared, kind: EEntryKind.SandboxNotice } as const
const prEvent = {
  ...shared,
  kind: EEntryKind.PrEvent,
  body: 'the body',
  repo: 'owner/repo',
  prNumber: 1,
} as const

const { Ok, Failed, Attention, Quiet } = ENoticeTone

type Case = [
  name: string,
  entry: TranscriptEntry,
  notice: Partial<EntryNotice> & { tone: ENoticeTone },
]

const CASES: readonly Case[] = [
  [
    'a clean shell',
    { ...ended, failed: false },
    { body: 'the output', tone: Ok, shellEnded: true },
  ],
  ['a failed shell', { ...ended, failed: true }, { body: 'the output', tone: Failed }],
  ['a clean service', { ...service, failed: false }, { body: 'the output', tone: Ok }],
  ['a failed service', { ...service, failed: true }, { body: 'the output', tone: Failed }],
  [
    'a shell that waits for input',
    { ...shell, kind: EEntryKind.BackgroundShellAwaitingInput },
    { body: 'the output', tone: Failed },
  ],
  [
    'a shell that matched',
    { ...shell, kind: EEntryKind.BackgroundShellMatched },
    { body: 'the output', tone: Ok },
  ],
  [
    'a shell that still runs',
    { ...shell, kind: EEntryKind.BackgroundShellStillRunning },
    { body: 'the output', tone: Ok },
  ],
  [
    'a finished MCP task',
    { ...mcpTask, tone: EMcpTaskEndingTone.Ok },
    { body: 'the output', tone: Ok },
  ],
  [
    'a failed MCP task',
    { ...mcpTask, tone: EMcpTaskEndingTone.Failed },
    { body: 'the output', tone: Failed },
  ],
  [
    'a canceled MCP task',
    { ...mcpTask, tone: EMcpTaskEndingTone.Quiet },
    { body: 'the output', tone: Quiet },
  ],
  [
    'a lost MCP task',
    { ...mcpTask, tone: EMcpTaskEndingTone.Attention },
    { body: 'the output', tone: Attention },
  ],
  [
    'an MCP task that does not open',
    { ...mcpTask, tone: EMcpTaskEndingTone.Ok, opens: false },
    { tone: Ok },
  ],
  [
    'an automatic summary',
    { ...summary, automatic: true },
    {
      title: 'Context above summarized automatically',
      body: 'the title',
      markdown: true,
      tone: Quiet,
    },
  ],
  [
    'a manual summary',
    summary,
    { title: 'Context above summarized', body: 'the title', markdown: true, tone: Quiet },
  ],
  [
    'a system notice',
    { ...shared, kind: EEntryKind.SystemNotice, content: 'the content' },
    { title: 'Atlas noticed — the title', body: 'the content', tone: Quiet },
  ],
  [
    'a pod out of memory in a command',
    { ...oom, command: 'bun test' },
    { body: 'bun test', tone: Failed },
  ],
  ['a pod out of memory', { ...oom, command: undefined }, { tone: Failed }],
  [
    'a model fallback',
    { ...shared, kind: EEntryKind.ModelFellBack, content: 'the content' },
    { body: 'the content', tone: Attention },
  ],
  ['an operator input', { ...shared, kind: EEntryKind.OperatorInput }, { tone: Quiet }],
  ['a pending rotation', { ...shared, kind: EEntryKind.RotationPending }, { tone: Quiet }],
  ['a written summary', { ...shared, kind: EEntryKind.SummaryWritten }, { tone: Quiet }],
  ['a system context', { ...shared, kind: EEntryKind.SystemContext, items: [] }, { tone: Quiet }],
  ['a one-paragraph sandbox notice', { ...setup, failed: false }, { tone: Quiet }],
  [
    'a failed sandbox notice of three paragraphs',
    { ...setup, text: 'first\n\nsecond\n\nthird', failed: true },
    { title: 'first', body: 'second\n\nthird', tone: Attention },
  ],
  ['a pull request event', { ...prEvent, failed: false }, { body: 'the body', tone: Ok }],
  ['a failed pull request event', { ...prEvent, failed: true }, { body: 'the body', tone: Failed }],
]

describe('entryNoticeOf', () => {
  it.each([...CASES])('words %s', (_name, entry, notice) => {
    expect(entryNoticeOf(entry)).toStrictEqual({ title: 'the title', body: '', ...notice })
  })

  it('leaves the kinds that each surface words for itself to that surface', () => {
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

    expect(entries.map(entryNoticeOf)).toEqual([null, null, null, null])
  })
})

describe('noticeToneOfFailed', () => {
  it('is failed for a failure and ok otherwise', () => {
    expect([true, false].map(noticeToneOfFailed)).toEqual([Failed, Ok])
  })
})
