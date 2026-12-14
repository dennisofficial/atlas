import { toCallId } from '@dltech/atlas-core'
import {
  EAuthor,
  ECallState,
  EEntryKind,
  toolsRanEntry,
  type ToolCall,
  type TranscriptEntry,
} from '@dltech/atlas-client/transcript'

export const operatorSaid = (key: string, flags: { steer?: boolean } = {}): TranscriptEntry => ({
  kind: EEntryKind.OperatorSaid,
  author: EAuthor.Operator,
  key,
  text: key,
  said: [key],
  steer: flags.steer ?? false,
  skills: [],
  files: [],
  attachments: [],
})

export const request = (key: string): TranscriptEntry => ({
  kind: EEntryKind.OperatorInput,
  author: EAuthor.Model,
  key,
  text: key,
})

export const thought = (key: string, flags: { interrupted?: boolean } = {}): TranscriptEntry => ({
  kind: EEntryKind.ModelThought,
  author: EAuthor.Model,
  key,
  text: key,
  streaming: false,
  heldOpen: false,
  interrupted: flags.interrupted ?? false,
})

export const said = (key: string, text = key): TranscriptEntry => ({
  kind: EEntryKind.ModelSaid,
  author: EAuthor.Model,
  key,
  text,
  streaming: false,
  interrupted: false,
  muted: false,
})

export const call = (args: {
  id: string
  name: string
  state?: ECallState
  at?: string | null
  settledAt?: string | null
}): ToolCall => ({
  callId: toCallId(args.id),
  name: args.name,
  input: { path: 'a.ts', newString: 'one\ntwo' },
  output: null,
  modelText: '',
  state: args.state ?? ECallState.Ok,
  note: null,
  at: args.at ?? null,
  settledAt: args.settledAt ?? null,
  attachments: [],
})

export const tools = (key: string, calls: readonly ToolCall[]): TranscriptEntry =>
  toolsRanEntry({ key, openedBy: calls[0]?.callId ?? toCallId(key), calls })

export const timed = (id: string, from: number, to: number): ToolCall =>
  call({
    id,
    name: 'read',
    at: new Date(Date.UTC(2026, 11, 14, 12, 0, from)).toISOString(),
    settledAt: new Date(Date.UTC(2026, 11, 14, 12, 0, to)).toISOString(),
  })

export const turnEnded = (
  over: { interrupted?: boolean; durationMs?: number } = {},
): TranscriptEntry => ({
  kind: EEntryKind.TurnEnded,
  author: EAuthor.Model,
  key: 'turn-1',
  text: '',
  durationMs: over.durationMs ?? 12_000,
  outputTokens: 0,
  endedAt: '2026-12-14T12:01:00.000Z',
  interrupted: over.interrupted ?? false,
})
