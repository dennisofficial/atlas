import { EAgentStatus, EAttachmentStore, toCallId, type Attachment } from '@dltech/atlas-core'
import {
  EAuthor,
  ECallState,
  ECardMemberKind,
  EEntryKind,
  toolsRanEntry,
  type AgentEndedEntry,
  type AgentReportedEntry,
  type ModelThoughtEntry,
  type OperatorSaidEntry,
  type SpawnItem,
  type ToolCall,
  type TranscriptEntry,
  type TurnEndedEntry,
} from '@dltech/atlas-client/transcript'

import { EFoldRowKind, type FoldRow } from '../../../../store/turn-folds'
import type { TranscriptRow } from '../../transcript-entries'
import { ESpawnDisplayKind, type SpawnDisplayEntry } from '../spawn-entries'

export const AT = '2026-12-17T10:00:00.000Z'

export const ANSWER_ID = 'evt_answer'

export const answerIds = new Set([ANSWER_ID])

export const thought = (key: string, over: Partial<ModelThoughtEntry> = {}): TranscriptEntry => ({
  kind: EEntryKind.ModelThought,
  author: EAuthor.Model,
  key,
  text: key,
  streaming: false,
  heldOpen: false,
  interrupted: false,
  ...over,
})

export const said = (key: string, text = 'Done.'): TranscriptEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key,
  text,
  streaming: false,
  interrupted: false,
  muted: false,
})

export const reported = (key: string, agentId: string): AgentReportedEntry => ({
  kind: EEntryKind.AgentReported,
  author: EAuthor.Model,
  key,
  text: 'progress',
  caption: '',
  agentId,
  agentType: 'builder',
  report: 'progress',
  attachments: [],
})

export const ended = (args: {
  key: string
  agentId: string
  failed?: boolean
  attachments?: readonly Attachment[]
}): AgentEndedEntry => ({
  kind: EEntryKind.AgentEnded,
  author: EAuthor.Model,
  key: args.key,
  text: 'Sub-agent finished',
  caption: '',
  agentId: args.agentId,
  agentType: 'builder',
  report: 'done',
  attachments: args.attachments ?? [],
  failed: args.failed ?? false,
})

export const operatorSaid = (key: string, text = 'next'): OperatorSaidEntry => ({
  kind: EEntryKind.OperatorSaid,
  author: EAuthor.Operator,
  key,
  text,
  said: [text],
  steer: false,
  skills: [],
  files: [],
  attachments: [],
})

export const attachment = (id: string): Attachment => ({
  id,
  name: `${id}.png`,
  mediaType: 'image/png',
  size: 1024,
  content: { store: EAttachmentStore.Upload, uploadId: id, pathname: `uploads/${id}.png` },
})

export const dock = (items: readonly SpawnItem[]): SpawnDisplayEntry => ({
  kind: ESpawnDisplayKind.Group,
  key: 'spawn-dock',
  members: items.map((item) => ({ kind: ECardMemberKind.Agent, item })),
})

export const call = (id: string, state = ECallState.Ok): ToolCall => ({
  callId: toCallId(id),
  name: 'read',
  input: { path: 'a.ts' },
  output: null,
  modelText: '',
  state,
  note: null,
  at: AT,
  settledAt: AT,
  attachments: [],
})

export const tools = (key: string, calls: readonly ToolCall[]): TranscriptEntry =>
  toolsRanEntry({ key, openedBy: calls[0]?.callId ?? toCallId('c0'), calls })

export const turnEnded = (): TurnEndedEntry => ({
  kind: EEntryKind.TurnEnded,
  author: EAuthor.Model,
  key: 'turn-1',
  text: '',
  durationMs: 12_000,
  outputTokens: 0,
  endedAt: AT,
  interrupted: false,
})

export const spawnItemOf = (over: Partial<SpawnItem> = {}): SpawnItem => ({
  id: 'spawn-a',
  agentId: 'thr_a',
  agentType: 'builder',
  intent: 'Move jobs',
  status: EAgentStatus.Finished,
  at: AT,
  endedAt: AT,
  ...over,
})

export const entry = (value: TranscriptEntry): SpawnDisplayEntry => ({
  kind: ESpawnDisplayKind.Entry,
  key: value.key,
  entry: value,
})

export const card = (items: readonly SpawnItem[]): SpawnDisplayEntry => ({
  kind: ESpawnDisplayKind.Group,
  key: `spawn-group:${items.map((item) => item.agentId).join('+')}`,
  members: items.map((item) => ({ kind: ECardMemberKind.Agent, item })),
})

export const foldOf = (rows: readonly TranscriptRow[]): FoldRow => {
  const found = rows.find((row): row is FoldRow => row.kind === EFoldRowKind.Fold)
  if (found === undefined) throw new Error('expected a fold row')
  return found
}

export const groupOf = (
  rows: readonly TranscriptRow[],
): Extract<TranscriptRow, { kind: ESpawnDisplayKind.Group }> => {
  const found = rows.find(
    (row): row is Extract<TranscriptRow, { kind: ESpawnDisplayKind.Group }> =>
      row.kind === ESpawnDisplayKind.Group && row.key.startsWith('spawn-group:bg:'),
  )
  if (found === undefined) throw new Error('expected an aggregate card')
  return found
}

export const keysOf = (rows: readonly TranscriptRow[]): string[] => rows.map((row) => row.key)
