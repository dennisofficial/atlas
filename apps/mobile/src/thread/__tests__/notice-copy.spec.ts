import { describe, expect, it } from 'bun:test'

import {
  EEntryKind,
  EMcpTaskEndingTone,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

import { ENoticeTone, type NoticeFields, noticeFieldsOf } from '../notice-fields'
import { sampleEntryOf } from './entry-samples'

const text = 'the title'
const output = 'the output'
const report = 'the report'
const files = { count: 2, added: 3, removed: 1 }

const ended = { ...sampleEntryOf[EEntryKind.BackgroundShellEnded], text, output }
const service = { ...sampleEntryOf[EEntryKind.ServiceEnded], text, output }
const mcpTask = { ...sampleEntryOf[EEntryKind.McpTaskEnded], text, output }
const summary = { ...sampleEntryOf[EEntryKind.HistoryCompacted], text: '## Plan' }
const oom = { ...sampleEntryOf[EEntryKind.PodOom], text }
const setup = sampleEntryOf[EEntryKind.SandboxNotice]
const prEvent = { ...sampleEntryOf[EEntryKind.PrEvent], text, body: 'the body' }
const agent = { ...sampleEntryOf[EEntryKind.AgentEnded], text, report }

type Case = [
  name: string,
  entry: TranscriptEntry,
  fields: Partial<NoticeFields> & { tone: ENoticeTone },
]

const CASES: readonly Case[] = [
  ['a clean shell ending', ended, { body: output, tone: ENoticeTone.Ok, shellEnded: true }],
  ['a failed shell ending', { ...ended, failed: true }, { body: output, tone: ENoticeTone.Failed }],
  ['a clean service ending', { ...service, failed: false }, { body: output, tone: ENoticeTone.Ok }],
  ['a failed service ending', service, { body: output, tone: ENoticeTone.Failed }],
  [
    'a shell that waits for input',
    { ...sampleEntryOf[EEntryKind.BackgroundShellAwaitingInput], text, output },
    { body: output, tone: ENoticeTone.Failed },
  ],
  [
    'a shell that matched',
    { ...sampleEntryOf[EEntryKind.BackgroundShellMatched], text, output },
    { body: output, tone: ENoticeTone.Ok },
  ],
  [
    'a shell that still runs',
    { ...sampleEntryOf[EEntryKind.BackgroundShellStillRunning], text, output },
    { body: output, tone: ENoticeTone.Ok },
  ],
  [
    'an MCP task Atlas lost',
    { ...mcpTask, tone: EMcpTaskEndingTone.Attention },
    { body: output, tone: ENoticeTone.Attention },
  ],
  ['an MCP task that does not open', { ...mcpTask, opens: false }, { tone: ENoticeTone.Ok }],
  [
    'an automatic summary',
    { ...summary, automatic: true },
    {
      title: 'Older context summarized automatically',
      body: '## Plan',
      markdown: true,
      tone: ENoticeTone.Quiet,
    },
  ],
  [
    'a system notice',
    { ...sampleEntryOf[EEntryKind.SystemNotice], text, content: 'the content' },
    { title: 'Atlas noticed — the title', body: 'the content', tone: ENoticeTone.Quiet },
  ],
  [
    'a pod that ran out of memory in a command',
    { ...oom, command: 'bun test' },
    { body: 'bun test', tone: ENoticeTone.Failed },
  ],
  ['a pod that ran out of memory in no known command', oom, { tone: ENoticeTone.Failed }],
  [
    'a model fallback',
    { ...sampleEntryOf[EEntryKind.ModelFellBack], text, content: 'the content' },
    { body: 'the content', tone: ENoticeTone.Attention },
  ],
  [
    'an operator input',
    { ...sampleEntryOf[EEntryKind.OperatorInput], text },
    { tone: ENoticeTone.Quiet },
  ],
  [
    'a system context',
    { ...sampleEntryOf[EEntryKind.SystemContext], text },
    { tone: ENoticeTone.Quiet },
  ],
  ['a sandbox notice of one paragraph', { ...setup, text }, { tone: ENoticeTone.Quiet }],
  [
    'a failed sandbox notice of three paragraphs',
    { ...setup, text: 'first\n\nsecond\n\nthird', failed: true },
    { title: 'first', body: 'second\n\nthird', tone: ENoticeTone.Attention },
  ],
  ['a pull request event', prEvent, { body: 'the body', tone: ENoticeTone.Ok }],
  [
    'a failed pull request event',
    { ...prEvent, failed: true },
    { body: 'the body', tone: ENoticeTone.Failed },
  ],
  [
    'a sub-agent that ended with files',
    { ...agent, files },
    { body: report, tone: ENoticeTone.Ok, files },
  ],
  [
    'a sub-agent that failed',
    { ...agent, failed: true },
    { body: report, tone: ENoticeTone.Failed },
  ],
  [
    'a sub-agent that reported',
    { ...sampleEntryOf[EEntryKind.AgentReported], text, report },
    { body: report, tone: ENoticeTone.Ok },
  ],
  [
    'a written recap',
    { ...sampleEntryOf[EEntryKind.TldrWritten], text },
    { tone: ENoticeTone.Quiet },
  ],
  [
    'an entry without copy of its own',
    { ...sampleEntryOf[EEntryKind.Rotated], text },
    { tone: ENoticeTone.Quiet },
  ],
]

describe('the mobile notice of a transcript entry', () => {
  it.each([...CASES])('shows %s', (_name, entry, fields) => {
    expect(noticeFieldsOf({ entry, now: 0 })).toStrictEqual({
      title: text,
      body: '',
      ...fields,
    })
  })
})
