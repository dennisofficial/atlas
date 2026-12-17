import { EAgentStatus } from '@dltech/atlas-core'

import {
  ECallState,
  EEntryKind,
  type ToolCall,
  type ToolRun,
  workSummaryOf,
} from '@dltech/atlas-client/transcript'

import {
  EMessageAuthor,
  ERowKind,
  ENoticeTone,
  type MessageRow,
  type NoticeRow,
  type SpawnGroupRow,
  type SpawnRow,
  type ThreadRow,
  type WorkItem,
  type WorkRow,
} from '../rows'
import { stepsOf } from '../work-rows'

export const NONE: ReadonlySet<string> = new Set()

export const ANSWER = new Set(['answer'])

export const stamp = (seconds: number): string =>
  new Date(Date.parse('2026-11-08T20:00:00.000Z') + seconds * 1000).toISOString()

export const call = (overrides: Partial<ToolCall> & { name: string }): ToolCall => ({
  callId: `call_${overrides.name}` as ToolCall['callId'],
  input: {},
  output: 'ok',
  modelText: '',
  state: ECallState.Ok,
  note: null,
  at: stamp(0),
  settledAt: stamp(1),
  attachments: [],
  ...overrides,
})

export const editCall = (path: string, newString: string): ToolCall =>
  call({ name: 'edit', input: { path, newString }, callId: `call_${path}` as ToolCall['callId'] })

export const toolsItem = (calls: ToolCall[]): WorkItem => ({
  kind: EEntryKind.ToolsRan,
  id: `run-${calls[0]?.callId}`,
  run: { key: 'run', openedBy: calls[0]?.callId, calls } as ToolRun,
  streaming: false,
})

export const thoughtItem = (stopped = false): WorkItem => ({
  kind: EEntryKind.ModelThought,
  id: 'thought',
  text: 'hmm',
  streaming: false,
  stopped,
})

export const work = (
  id: string,
  startedAt: number,
  items: WorkItem[] = [toolsItem([call({ name: 'read' })])],
  running = false,
): WorkRow => ({
  kind: ERowKind.Work,
  id: `work:${id}`,
  items,
  summary: workSummaryOf(stepsOf(items)),
  running,
  durationMs: undefined,
  startedAt: stamp(startedAt),
  endedAt: stamp(startedAt + 1),
})

export const message = (
  id: string,
  at: number,
  overrides: Partial<MessageRow> = {},
  author = EMessageAuthor.Atlas,
): MessageRow => ({
  kind: ERowKind.Message,
  id,
  author,
  at: stamp(at),
  text: id,
  streaming: false,
  steer: false,
  attachments: [],
  ...overrides,
})

export const you = (id: string): MessageRow => message(id, 0, {}, EMessageAuthor.You)

export const steer = (id: string, at: number): MessageRow =>
  message(id, at, { steer: true }, EMessageAuthor.You)

export const notice = (id: string, request = false): NoticeRow => ({
  kind: ERowKind.Notice,
  id,
  at: undefined,
  title: id,
  body: '',
  tone: ENoticeTone.Quiet,
  ...(request ? { request: true as const } : {}),
})

export const subagentReport = (id: string, agentId: string): NoticeRow => ({
  ...notice(id),
  report: true,
  agentId,
})

export const teammateReport = (id: string, at: number): MessageRow =>
  message(id, at, { report: true, caption: 'From a teammate' })

export const idsOf = (rows: readonly ThreadRow[]): string[] => rows.map((row) => row.id)

export const labelOf = (rows: readonly ThreadRow[], id: string): string => {
  const row = rows.find((entry) => entry.id === id)
  if (row?.kind !== ERowKind.Fold) throw new Error(`no fold ${id}`)
  return row.label
}

export const spawn = (id: string, at: number, extra: Partial<SpawnRow> = {}): SpawnRow => ({
  kind: ERowKind.Spawn,
  id,
  agentId: `agent-${id}`,
  agentType: 'explore',
  intent: id,
  status: EAgentStatus.Running,
  at: stamp(at),
  endedAt: stamp(at + 1),
  ...extra,
})

export const settled = (id: string, at: number): SpawnRow =>
  spawn(id, at, { status: EAgentStatus.Finished })

export const groupOf = (rows: readonly ThreadRow[]): SpawnGroupRow => {
  const group = rows.find((row) => row.kind === ERowKind.SpawnGroup)
  if (group?.kind !== ERowKind.SpawnGroup) throw new Error('no spawn group')
  return group
}

export const memberIdsOf = (rows: readonly ThreadRow[]): string[] =>
  groupOf(rows).members.map((member) => member.id)

export const turn = (): ThreadRow[] => [
  you('u1'),
  work('a', 1),
  message('mid', 5),
  work('b', 6),
  message('answer', 252),
]
