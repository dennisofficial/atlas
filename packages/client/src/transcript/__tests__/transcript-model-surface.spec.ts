import { describe, expect, expectTypeOf, it } from 'bun:test'

import type * as transcript from '../index'
import * as model from '../transcript-model'
import { EAuthor, EEntryKind, type TranscriptEntry } from '../transcript-model'

type SharedField = 'kind' | 'author' | 'key' | 'text'
type OwnField<Entry> = Exclude<keyof Entry, SharedField>
type OptionalField<Entry> = {
  [Field in OwnField<Entry>]-?: object extends Pick<Entry, Field> ? Field : never
}[OwnField<Entry>]

type EntryOfKind = { [Kind in EEntryKind]: Extract<TranscriptEntry, { kind: Kind }> }
type FieldsOfKind = {
  [Kind in EEntryKind]: {
    required: Exclude<OwnField<EntryOfKind[Kind]>, OptionalField<EntryOfKind[Kind]>>
    optional: OptionalField<EntryOfKind[Kind]>
  }
}

type NamedEntries = {
  [EEntryKind.OperatorSaid]: transcript.OperatorSaidEntry
  [EEntryKind.AgentSaid]: transcript.AgentSaidEntry
  [EEntryKind.ModelSaid]: transcript.ModelSaidEntry
  [EEntryKind.ModelThought]: transcript.ModelThoughtEntry
  [EEntryKind.ToolsRan]: transcript.ToolsRanEntry
  [EEntryKind.HistoryCompacted]: transcript.HistoryCompactedEntry
  [EEntryKind.SummaryWritten]: transcript.SummaryWrittenEntry
  [EEntryKind.BackgroundShellEnded]: transcript.BackgroundShellEndedEntry
  [EEntryKind.BackgroundShellAwaitingInput]: transcript.BackgroundShellAwaitingInputEntry
  [EEntryKind.BackgroundShellMatched]: transcript.BackgroundShellMatchedEntry
  [EEntryKind.BackgroundShellStillRunning]: transcript.BackgroundShellStillRunningEntry
  [EEntryKind.ServiceEnded]: transcript.ServiceEndedEntry
  [EEntryKind.McpTaskEnded]: transcript.McpTaskEndedEntry
  [EEntryKind.PodOom]: transcript.PodOomEntry
  [EEntryKind.AgentEnded]: transcript.AgentEndedEntry
  [EEntryKind.AgentReported]: transcript.AgentReportedEntry
  [EEntryKind.TldrWritten]: transcript.TldrWrittenEntry
  [EEntryKind.TurnEnded]: transcript.TurnEndedEntry
  [EEntryKind.SandboxNotice]: transcript.SandboxNoticeEntry
  [EEntryKind.SandboxWake]: transcript.SandboxWakeEntry
  [EEntryKind.ModelFellBack]: transcript.ModelFellBackEntry
  [EEntryKind.Rotated]: transcript.RotatedEntry
  [EEntryKind.RotationPending]: transcript.RotationPendingEntry
  [EEntryKind.OperatorInput]: transcript.OperatorInputEntry
  [EEntryKind.OperatorRequest]: transcript.OperatorRequestEntry
  [EEntryKind.SignIn]: transcript.SignInEntry
  [EEntryKind.SystemContext]: transcript.SystemContextEntry
  [EEntryKind.SystemNotice]: transcript.SystemNoticeEntry
  [EEntryKind.PrEvent]: transcript.PrEventEntry
}

const FIELDS = {
  'operator-said': {
    required: ['said', 'steer', 'skills', 'files', 'attachments'],
    optional: ['command', 'clientId'],
  },
  'agent-said': { required: ['sender', 'senderSessionId', 'attachments'], optional: [] },
  'model-said': {
    required: ['streaming', 'interrupted', 'muted'],
    optional: ['stopped', 'attachments'],
  },
  'model-thought': { required: ['streaming', 'heldOpen', 'interrupted'], optional: ['stopped'] },
  'tools-ran': { required: ['streaming', 'interrupted', 'run'], optional: [] },
  'history-compacted': { required: ['compactedEntries'], optional: ['automatic'] },
  'summary-written': { required: [], optional: [] },
  'background-shell-ended': { required: ['shellId', 'output', 'failed'], optional: [] },
  'background-shell-awaiting-input': { required: ['shellId', 'output'], optional: [] },
  'background-shell-matched': { required: ['shellId', 'output'], optional: [] },
  'background-shell-still-running': { required: ['shellId', 'output'], optional: [] },
  'service-ended': { required: ['serviceId', 'output', 'failed'], optional: [] },
  'mcp-task-ended': {
    required: ['server', 'tool', 'toolCallId', 'tone', 'output', 'opens', 'failed'],
    optional: [],
  },
  'pod-oom': { required: ['command', 'kills'], optional: [] },
  'agent-ended': {
    required: ['caption', 'agentId', 'agentType', 'report', 'attachments', 'failed'],
    optional: ['files'],
  },
  'agent-reported': {
    required: ['caption', 'agentId', 'agentType', 'report', 'attachments'],
    optional: [],
  },
  'tldr-written': { required: ['anchorSeq', 'throughSeq'], optional: ['status', 'streaming'] },
  'turn-ended': {
    required: ['durationMs', 'outputTokens', 'endedAt', 'interrupted'],
    optional: [],
  },
  'sandbox-notice': { required: ['failed'], optional: [] },
  'sandbox-wake': {
    required: [
      'state',
      'provider',
      'startedAt',
      'stage',
      'sleptForMs',
      'durationMs',
      'reason',
      'report',
      'failure',
      'sandboxReason',
    ],
    optional: [],
  },
  'model-fell-back': { required: ['content'], optional: [] },
  rotated: { required: ['handoff'], optional: ['instructions'] },
  'rotation-pending': { required: [], optional: [] },
  'operator-input': { required: [], optional: [] },
  'operator-request': {
    required: ['callId', 'prompt', 'state'],
    optional: ['shellId', 'path', 'bytes', 'reason'],
  },
  'sign-in': {
    required: ['subject', 'title', 'sessionId', 'url'],
    optional: ['expiresAt', 'result', 'reason'],
  },
  'system-context': { required: ['items'], optional: [] },
  'system-notice': { required: ['content'], optional: [] },
  'pr-event': { required: ['body', 'failed', 'repo', 'prNumber'], optional: [] },
} as const

type PinnedFields = {
  [Kind in EEntryKind]: {
    required: (typeof FIELDS)[`${Kind}`]['required'][number]
    optional: (typeof FIELDS)[`${Kind}`]['optional'][number]
  }
}

describe('transcript model surface', () => {
  it('exports the authors, the entry kinds and the tools row builder at runtime', () => {
    expect(Object.keys(model).sort()).toEqual(['EAuthor', 'EEntryKind', 'toolsRanEntry'])
    expect(Object.values(EAuthor)).toEqual([EAuthor.Operator, EAuthor.Model])
    expect(Object.values(EAuthor).map(String)).toEqual(['operator', 'model'])
  })

  it('keeps every entry kind and its value', () => {
    expect(Object.values(EEntryKind).map(String).sort()).toEqual(Object.keys(FIELDS).sort())
  })

  it('names one entry type for each kind', () => {
    expectTypeOf<TranscriptEntry['kind']>().toEqualTypeOf<EEntryKind>()
    expectTypeOf<NamedEntries>().toEqualTypeOf<EntryOfKind>()
  })

  it('keeps the required and optional fields of each entry', () => {
    expectTypeOf<PinnedFields>().toEqualTypeOf<FieldsOfKind>()
  })

  it('gives every entry a kind, an author, a key and a text', () => {
    expectTypeOf<TranscriptEntry>().toExtend<{
      kind: EEntryKind
      author: EAuthor
      key: string
      text: string
    }>()
  })

  it('gives only an operator message the operator as its author', () => {
    expectTypeOf<
      Extract<TranscriptEntry, { author: EAuthor.Operator }>
    >().toEqualTypeOf<transcript.OperatorSaidEntry>()
  })

  it('names the parts of a system context entry and an operator request', () => {
    expectTypeOf<transcript.SystemContextEntry['items']>().toEqualTypeOf<
      readonly transcript.SystemContextItem[]
    >()
    expectTypeOf<transcript.SystemContextItem>().toEqualTypeOf<{
      key: string
      label: string
      content: string
      superseded: boolean
      removed: boolean
    }>()
    expectTypeOf<transcript.OperatorRequestEntry['state']>().toEqualTypeOf<
      'pending' | 'delivered' | 'cancelled' | 'abandoned' | 'expired' | 'failed'
    >()
    expectTypeOf<transcript.OperatorRequestState>().toEqualTypeOf<
      transcript.OperatorRequestEntry['state']
    >()
  })
})
