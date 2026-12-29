import type {
  EMcpTaskOutcome,
  EMcpTaskStatus,
  JsonValue,
  McpTaskLink,
  McpTaskLinkAnswer,
} from '@dltech/atlas-core'

export type McpTaskRow = {
  id: string
  sessionId: string
  threadId: string
  toolCallId: string
  server: string
  serverUrl: string
  tool: string
  serverTaskId: string
  discover: JsonValue | null
  status: EMcpTaskStatus
  statusMessage: string | null
  links: McpTaskLink[]
  linkAnswers: McpTaskLinkAnswer[]
  startedAt: string
  pollIntervalMs: number
  nextPollAt: string
  leaseOwner: string | null
  leaseUntil: string | null
  unknownSince: string | null
  cancelPending: boolean
  endedAt: string | null
  outcome: EMcpTaskOutcome | null
}

export type McpTaskDraft = Omit<
  McpTaskRow,
  | 'id'
  | 'links'
  | 'linkAnswers'
  | 'leaseOwner'
  | 'leaseUntil'
  | 'unknownSince'
  | 'cancelPending'
  | 'endedAt'
  | 'outcome'
>

export type McpTaskUpdate = {
  id: string
  leaseOwner: string
  status?: EMcpTaskStatus | undefined
  statusMessage?: string | null | undefined
  links?: McpTaskLink[] | undefined
  sentLinkKeys?: readonly string[] | undefined
  pollIntervalMs?: number | undefined
  nextPollAt?: string | undefined
  claimedPollAt?: string | undefined
  unknownSince?: string | null | undefined
  cancelPending?: boolean | undefined
  releaseLease?: boolean | undefined
}

export interface McpTaskTx {
  findOpenMcpTask(params: {
    sessionId: string
    server: string
    serverTaskId: string
  }): Promise<McpTaskRow | undefined>
  insertMcpTask(row: McpTaskDraft): Promise<McpTaskRow>
  lockMcpTask(params: { id: string }): Promise<McpTaskRow | undefined>
  readSessionMcpTasks(sessionId: string): Promise<McpTaskRow[]>
  claimMcpTasks(params: {
    owner: string
    now: string
    leaseUntil: string
    limit: number
  }): Promise<McpTaskRow[]>
  updateMcpTask(update: McpTaskUpdate): Promise<boolean>
  endMcpTask(params: {
    id: string
    leaseOwner?: string | undefined
    endedAt: string
    outcome: EMcpTaskOutcome
  }): Promise<boolean>
  endSessionMcpTasks(params: {
    sessionId: string
    endedAt: string
    outcome: EMcpTaskOutcome
  }): Promise<McpTaskRow[]>
  releaseMcpTasks(owner: string): Promise<void>
  requestMcpTaskCancel(params: { id: string; at: string }): Promise<void>
  answerMcpTaskLink(params: { id: string; answers: McpTaskLinkAnswer[]; at: string }): Promise<void>
  nextMcpTaskPollAt(now: string): Promise<string | undefined>
}
