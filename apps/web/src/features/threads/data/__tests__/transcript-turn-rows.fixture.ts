import { EWorkAction } from '@dltech/atlas-client/transcript'
import { EAgentStatus } from '@dltech/atlas-core'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import {
  ENoticeTone,
  ETranscriptKind,
  type ReportItem,
  type SpawnItem,
  type ToolCallItem,
  type TranscriptRow,
} from '../transcript-items'

type RowOf<TKind extends ETranscriptKind> = Extract<TranscriptRow, { kind: TKind }>

export const clock = (seconds: number): string =>
  new Date(Date.UTC(2026, 11, 30, 12, 0, seconds)).toISOString()

const stampOf = (seconds: number | undefined): { at?: string } =>
  seconds === undefined ? {} : { at: clock(seconds) }

export const userRow = (id: string, seconds?: number): RowOf<ETranscriptKind.User> => ({
  kind: ETranscriptKind.User,
  id,
  text: id,
  ...stampOf(seconds),
})

export const agentRow = (id: string, seconds?: number): RowOf<ETranscriptKind.Agent> => ({
  kind: ETranscriptKind.Agent,
  id,
  text: id,
  streaming: false,
  ...stampOf(seconds),
})

export const saidRow = (id: string, seconds?: number): RowOf<ETranscriptKind.Agent> => ({
  ...agentRow(id, seconds),
  sender: 'From Rewrite',
})

export const thoughtRow = (id: string, seconds?: number): RowOf<ETranscriptKind.Thought> => ({
  kind: ETranscriptKind.Thought,
  id,
  text: id,
  streaming: false,
  heldOpen: false,
  ...stampOf(seconds),
})

export const callOf = (args: {
  id: string
  at?: string
  settledAt?: string
  failed?: boolean
}): ToolCallItem => ({
  id: args.id,
  kind: EToolKind.Shell,
  state: EToolState.Done,
  label: 'ls',
  work: {
    action: EWorkAction.Command,
    path: null,
    running: false,
    failed: args.failed ?? false,
    live: 'Running ls',
  },
  ...(args.at === undefined ? {} : { at: args.at }),
  ...(args.settledAt === undefined ? {} : { settledAt: args.settledAt }),
})

export const toolsRow = (
  id: string,
  seconds?: number,
  calls: ToolCallItem[] = [callOf({ id: `${id}-call` })],
): RowOf<ETranscriptKind.Tools> => ({
  kind: ETranscriptKind.Tools,
  id,
  calls,
  ...stampOf(seconds),
})

export const browserRow = (id: string, seconds?: number): RowOf<ETranscriptKind.Browser> => ({
  kind: ETranscriptKind.Browser,
  id,
  group: { key: id, title: 'example.com', actions: [], running: false, failed: false },
  ...stampOf(seconds),
})

export const spawnRow = (id: string, seconds?: number): SpawnItem => ({
  kind: ETranscriptKind.Spawn,
  id,
  agentId: id,
  agentType: 'builder',
  intent: id,
  status: EAgentStatus.Running,
  ...stampOf(seconds),
})

export const reportRow = (id: string, seconds?: number): ReportItem => ({
  kind: ETranscriptKind.Report,
  id,
  agentId: id,
  agentType: 'builder',
  intent: id,
  elapsed: '1m',
  failed: false,
  ...stampOf(seconds),
})

export const noticeRow = (id: string, seconds?: number): RowOf<ETranscriptKind.Notice> => ({
  kind: ETranscriptKind.Notice,
  id,
  title: id,
  body: '',
  tone: ENoticeTone.Quiet,
  ...stampOf(seconds),
})

export const signInRow = (id: string, seconds?: number): RowOf<ETranscriptKind.SignIn> => ({
  kind: ETranscriptKind.SignIn,
  id,
  text: id,
  subject: 'linear',
  title: 'Linear',
  sessionId: 'session_1',
  url: 'https://example.com/sign-in',
  ...stampOf(seconds),
})

export const requestRow = (id: string, seconds?: number): RowOf<ETranscriptKind.Request> => ({
  kind: ETranscriptKind.Request,
  id,
  text: id,
  callId: `${id}-call`,
  prompt: 'The login code',
  state: 'pending',
  ...stampOf(seconds),
})

export const rotationRow = (id: string, seconds?: number): RowOf<ETranscriptKind.Rotation> => ({
  kind: ETranscriptKind.Rotation,
  id,
  text: id,
  handoff: 'What is left',
  ...stampOf(seconds),
})
