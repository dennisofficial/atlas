import {
  type BacklogEntry,
  type BacklogItem,
  EBacklogState,
  normalizedPrRepo,
} from '@dltech/atlas-core'

import {
  type BacklogFilter,
  type BacklogItemKey,
  type BacklogTx,
  EBacklogOrder,
} from '../../backlog-port'
import type { State } from './memory-state'
import type { MemoryTxScope } from './memory-tx-scope'

const keyOf = (key: BacklogItemKey): string => `${key.projectId}#${key.number}`

const textOf = (item: BacklogItem): string =>
  [item.title, item.problem, item.evidence, item.report, item.reason ?? ''].join('\n').toLowerCase()

const withoutDeletedRoutine = (params: { state: State; item: BacklogItem }): BacklogItem => {
  const { item, state } = params
  const gone = item.routineId !== null && !state.routines.has(item.routineId)
  return structuredClone(gone ? { ...item, routineId: null } : item)
}

const itemsOf = (state: State): BacklogItem[] =>
  [...state.backlog.values()].map((item) => withoutDeletedRoutine({ state, item }))

const closedFrom = (item: BacklogItem, since: string): boolean =>
  item.closedAt !== null && Date.parse(item.closedAt) >= Date.parse(since)

const filteredIn = (params: BacklogFilter & { state: State }): BacklogItem[] =>
  itemsOf(params.state).filter((item) => {
    if (item.projectId !== params.projectId) return false
    if (params.states !== undefined && !params.states.includes(item.state)) return false
    if (params.routineId !== undefined && item.routineId !== params.routineId) return false
    if (params.closedSince !== undefined && !closedFrom(item, params.closedSince)) return false
    return (params.words ?? []).every((word) => textOf(item).includes(word.toLowerCase()))
  })

const byRank = (left: BacklogItem, right: BacklogItem): number =>
  left.position - right.position || left.number - right.number

const byLastClosed = (left: BacklogItem, right: BacklogItem): number =>
  (right.closedAt ?? '').localeCompare(left.closedAt ?? '') || right.number - left.number

const storedIn = (params: { state: State; item: BacklogItem }): void => {
  params.state.backlog.set(keyOf(params.item), structuredClone(params.item))
}

export const backlogTxOf = ({ state }: MemoryTxScope): BacklogTx => {
  return {
    async lockBacklog() {},
    async nextBacklogNumber(projectId) {
      return Math.max(0, ...filteredIn({ state, projectId }).map((item) => item.number)) + 1
    },
    async readBacklogItem(key) {
      const item = state.backlog.get(keyOf(key))
      return item === undefined ? undefined : withoutDeletedRoutine({ state, item })
    },
    async listBacklogItems({ order, limit, ...filter }) {
      return filteredIn({ state, ...filter })
        .sort(order === EBacklogOrder.Rank ? byRank : byLastClosed)
        .slice(0, limit)
    },
    async countBacklogItems(params) {
      return filteredIn({ state, ...params }).length
    },
    async openBacklogDecisions(projectIds) {
      return itemsOf(state).filter(
        (item) => item.state === EBacklogState.NeedsDecision && projectIds.includes(item.projectId),
      )
    },
    async backlogItemsHeldBy(sessionIds) {
      return itemsOf(state).filter(
        (item) => item.sessionId !== null && sessionIds.includes(item.sessionId),
      )
    },
    async backlogItemsOfPullRequest({ repo, number }) {
      return itemsOf(state).filter(
        ({ pullRequest }) =>
          pullRequest?.repo === normalizedPrRepo(repo) && pullRequest.number === number,
      )
    },
    async insertBacklogItem(item) {
      if (state.backlog.has(keyOf(item))) throw new Error(`duplicate backlog item ${keyOf(item)}`)
      storedIn({ state, item })
    },
    async writeBacklogItem(item) {
      if (!state.backlog.has(keyOf(item))) {
        throw new Error(`backlog item ${keyOf(item)} is missing`)
      }
      storedIn({ state, item })
    },
    async writeBacklogSeats({ projectId, seats }) {
      for (const { number, position } of seats) {
        const item = state.backlog.get(keyOf({ projectId, number }))
        if (item !== undefined) storedIn({ state, item: { ...item, position } })
      }
    },
    async insertBacklogEntries({ entries, ...key }) {
      const kept = state.backlogEntries.get(keyOf(key)) ?? []
      state.backlogEntries.set(keyOf(key), [...kept, ...entries])
    },
    async readBacklogEntries(key): Promise<BacklogEntry[]> {
      return [...(state.backlogEntries.get(keyOf(key)) ?? [])]
    },
    async readBacklogNames({ sessionIds, routineIds }) {
      const sessions = sessionIds.flatMap((id) => {
        const session = state.sessions.get(id)
        return session === undefined ? [] : [[id, session.title] as const]
      })
      const routines = routineIds.flatMap((id) => {
        const routine = state.routines.get(id)
        return routine === undefined ? [] : [[id, routine.name] as const]
      })
      return { sessions: new Map(sessions), routines: new Map(routines) }
    },
    async readBacklogLimit(projectId) {
      return state.projects.get(projectId)?.backlogLimit ?? null
    },
    async announceBacklog(projectId) {
      state.backlogChanges.push(projectId)
    },
  }
}
