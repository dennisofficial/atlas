import {
  type BacklogEntry,
  type BacklogItem,
  backlogBasisSchema,
  backlogDecisionSchema,
  EBacklogActor,
  EBacklogEntryKind,
  EBacklogPullRequestState,
  EBacklogState,
} from '@dltech/atlas-core'
import type { Row } from '@dltech/atlas-db'
import { z } from 'zod'

const areaSchema = z.array(z.string())
const stateSchema = z.enum(EBacklogState)
const pullRequestStateSchema = z.enum(EBacklogPullRequestState)
const entryKindSchema = z.enum(EBacklogEntryKind)
const actorSchema = z.enum(EBacklogActor)

const isoOrNull = (value: Date | null): string | null =>
  value === null ? null : value.toISOString()

const dateOrNull = (value: string | null): Date | null => (value === null ? null : new Date(value))

const pullRequestOf = (row: Row<'BacklogItem'>): BacklogItem['pullRequest'] => {
  if (row.prRepo === null || row.prNumber === null) return null
  return {
    repo: row.prRepo,
    number: row.prNumber,
    state: pullRequestStateSchema.parse(row.prState),
  }
}

export const toBacklogItem = (row: Row<'BacklogItem'>): BacklogItem => ({
  projectId: row.projectId,
  number: row.number,
  title: row.title,
  routineId: row.routineId,
  problem: row.problem,
  evidence: row.evidence,
  report: row.report,
  position: row.position,
  state: stateSchema.parse(row.state),
  reason: row.reason,
  basis: row.basis === null ? null : backlogBasisSchema.parse(row.basis),
  sessionId: row.sessionId,
  claimedAt: isoOrNull(row.claimedAt),
  foundBySessionId: row.foundBySessionId,
  lastSessionId: row.lastSessionId,
  area: areaSchema.parse(row.area),
  pullRequest: pullRequestOf(row),
  decision: row.decision === null ? null : backlogDecisionSchema.parse(row.decision),
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  closedAt: isoOrNull(row.closedAt),
})

export const fromBacklogItem = (item: BacklogItem) => ({
  projectId: item.projectId,
  number: item.number,
  title: item.title,
  routineId: item.routineId,
  problem: item.problem,
  evidence: item.evidence,
  report: item.report,
  position: item.position,
  state: item.state,
  reason: item.reason,
  basis: item.basis,
  sessionId: item.sessionId,
  claimedAt: dateOrNull(item.claimedAt),
  foundBySessionId: item.foundBySessionId,
  lastSessionId: item.lastSessionId,
  area: item.area,
  prRepo: item.pullRequest?.repo ?? null,
  prNumber: item.pullRequest?.number ?? null,
  prState: item.pullRequest?.state ?? null,
  decision: item.decision,
  createdAt: new Date(item.createdAt),
  updatedAt: new Date(item.updatedAt),
  closedAt: dateOrNull(item.closedAt),
})

export const toBacklogEntry = (row: Row<'BacklogEntry'>): BacklogEntry => ({
  kind: entryKindSchema.parse(row.kind),
  actor: actorSchema.parse(row.actor),
  sessionId: row.sessionId,
  note: row.note,
  at: row.at.toISOString(),
})
