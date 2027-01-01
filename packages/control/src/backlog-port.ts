import type {
  BacklogEntry,
  BacklogItem,
  BacklogSeat,
  EBacklogPullRequestState,
  EBacklogState,
} from '@dltech/atlas-core'

export type BacklogItemKey = { projectId: string; number: number }

export type BacklogFilter = {
  projectId: string
  states?: readonly EBacklogState[] | undefined
  routineId?: string | null | undefined
  words?: readonly string[] | undefined
}

export enum EBacklogOrder {
  Rank = 'rank',
  LastClosed = 'last-closed',
}

export type BacklogListParams = BacklogFilter & { order: EBacklogOrder; limit: number }

export type BacklogNames = {
  sessions: ReadonlyMap<string, string | null>
  routines: ReadonlyMap<string, string>
}

export type BacklogPullRequestKey = {
  repo: string
  number: number
  notState?: EBacklogPullRequestState | undefined
}

export interface BacklogTx {
  lockBacklog(projectId: string): Promise<void>
  nextBacklogNumber(projectId: string): Promise<number>
  readBacklogItem(key: BacklogItemKey): Promise<BacklogItem | undefined>
  listBacklogItems(params: BacklogListParams): Promise<BacklogItem[]>
  countBacklogItems(params: BacklogFilter): Promise<number>
  openBacklogDecisions(projectIds: readonly string[]): Promise<BacklogItem[]>
  backlogItemsHeldBy(sessionIds: readonly string[]): Promise<BacklogItem[]>
  insertBacklogItem(item: BacklogItem): Promise<void>
  writeBacklogItem(item: BacklogItem): Promise<void>
  writeBacklogSeats(params: { projectId: string; seats: readonly BacklogSeat[] }): Promise<void>
  insertBacklogEntries(params: BacklogItemKey & { entries: readonly BacklogEntry[] }): Promise<void>
  readBacklogEntries(key: BacklogItemKey): Promise<BacklogEntry[]>
  readBacklogNames(params: {
    sessionIds: readonly string[]
    routineIds: readonly string[]
  }): Promise<BacklogNames>
  readBacklogLimit(projectId: string): Promise<number | null>
  announceBacklog(projectId: string): Promise<void>
}
