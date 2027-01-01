import { type BacklogItem, EBacklogState } from '@dltech/atlas-core'

import type { FactoryBacklogCounts, FactoryTx } from '../../factory-port'
import type { RoutineRunRow } from '../../routine-rows'
import { userRoutinesIn } from './memory-routines'
import type { State } from './memory-state'

type FactoryReads = Pick<
  FactoryTx,
  | 'listFactoryRoutines'
  | 'latestRoutineRuns'
  | 'readMainThreads'
  | 'factoryBacklogCounts'
  | 'oldestBacklogDecisions'
>

const latestRunIn = (state: State, routineId: string): RoutineRunRow[] => {
  const [run] = state.routineRuns
    .filter(
      (entry) =>
        entry.routineId === routineId &&
        (entry.outcome === 'started' || entry.outcome === 'failed'),
    )
    .toSorted((left, right) => right.at.localeCompare(left.at) || right.id.localeCompare(left.id))
  if (run === undefined) return []
  return [{ ...run, reason: run.reason ?? null, sessionId: run.sessionId ?? null }]
}

const itemsIn = (state: State, projectIds: readonly string[]): BacklogItem[] =>
  [...state.backlog.values()].filter((item) => projectIds.includes(item.projectId))

const countsOf = (items: readonly BacklogItem[], shippedSince: string): FactoryBacklogCounts => ({
  shipped: items.filter(
    (item) =>
      item.state === EBacklogState.Shipped &&
      item.closedAt !== null &&
      Date.parse(item.closedAt) >= Date.parse(shippedSince),
  ).length,
  inReview: items.filter((item) => item.state === EBacklogState.InReview).length,
  decisions: items.filter((item) => item.state === EBacklogState.NeedsDecision).length,
})

const byAskedAt = (left: BacklogItem, right: BacklogItem): number =>
  (left.decision?.askedAt ?? '').localeCompare(right.decision?.askedAt ?? '') ||
  left.projectId.localeCompare(right.projectId) ||
  left.number - right.number

export const factoryReadsOf = (state: State): FactoryReads => ({
  async listFactoryRoutines(projectIds) {
    return projectIds.flatMap((projectId) => {
      const owner = state.projects.get(projectId)?.ownerUserId
      if (owner === undefined) return []
      return userRoutinesIn({ state, userId: owner, projectId }).filter(
        (row) => row.jobKind !== null,
      )
    })
  },
  async latestRoutineRuns(routineIds) {
    return routineIds.flatMap((routineId) => latestRunIn(state, routineId))
  },
  async readMainThreads(sessionIds) {
    return new Map(
      sessionIds.flatMap((sessionId) => {
        const session = state.sessions.get(sessionId)
        return session === undefined ? [] : [[sessionId, session.mainThreadId] as const]
      }),
    )
  },
  async factoryBacklogCounts({ projectIds, shippedSince }) {
    return new Map(
      projectIds.map((projectId) => [
        projectId,
        countsOf(itemsIn(state, [projectId]), shippedSince),
      ]),
    )
  },
  async oldestBacklogDecisions({ projectIds, limit }) {
    return itemsIn(state, projectIds)
      .filter((item) => item.state === EBacklogState.NeedsDecision)
      .toSorted(byAskedAt)
      .slice(0, limit)
      .map((item) => structuredClone(item))
  },
})
