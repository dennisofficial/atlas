import {
  type BacklogActor,
  type BacklogBoard,
  claimBacklogItem,
  EBacklogActor,
  EBacklogChange,
  type EClaimEnd,
  stepBacklogItem,
} from '@dltech/atlas-core'

import {
  type BacklogScope,
  type BacklogWrite,
  lockClaimantIn,
  openItemsIn,
  requireItemIn,
  writeStepIn,
} from './backlog-tx-helpers'
import type { ControlTx } from './port'

export const boardIn = async (args: {
  tx: ControlTx
  projectId: string
  number: number
}): Promise<BacklogBoard> => {
  const open = await openItemsIn(args)
  return {
    others: open.filter((item) => item.number !== args.number),
    limit: await args.tx.readBacklogLimit(args.projectId),
  }
}

export const claimBacklogItemIn = async (args: {
  tx: ControlTx
  scope: BacklogScope
  number: number
  sessionId: string
  area?: readonly string[] | undefined
  by: BacklogActor
  at: string
}): Promise<BacklogWrite> => {
  const { tx, scope, number, sessionId, area, by, at } = args
  await lockClaimantIn(args)
  await tx.lockBacklog(scope.projectId)
  const item = await requireItemIn({ tx, scope, number })
  const board = await boardIn({ tx, projectId: scope.projectId, number })
  const step = claimBacklogItem({ item, sessionId, area, board, by, at })
  if (!step.ok) return { ok: false, item, refusal: step.refusal }
  await writeStepIn({ tx, before: item, item: step.item, entries: step.entries })
  return { ok: true, item: step.item }
}

const projectsOfSessionsIn = async (args: {
  tx: ControlTx
  sessionIds: readonly string[]
}): Promise<string[]> => {
  const projectIds = new Set<string>()
  for (const sessionId of args.sessionIds) {
    const projectId = (await args.tx.readSession({ sessionId }))?.projectId ?? null
    if (projectId !== null) projectIds.add(projectId)
  }
  return [...projectIds].sort()
}

export const endBacklogClaimsIn = async (args: {
  tx: ControlTx
  sessionIds: readonly string[]
  cause: EClaimEnd
  at: string
}): Promise<void> => {
  const { tx, sessionIds, cause, at } = args
  for (const projectId of await projectsOfSessionsIn({ tx, sessionIds })) {
    await tx.lockBacklog(projectId)
  }
  const held = await tx.backlogItemsHeldBy(sessionIds)
  for (const item of held) {
    if (item.sessionId === null) continue
    const step = stepBacklogItem({
      item,
      change: { type: EBacklogChange.EndClaim, sessionId: item.sessionId, cause },
      by: { kind: EBacklogActor.Atlas },
      at,
    })
    if (!step.ok) continue
    await writeStepIn({ tx, before: item, item: step.item, entries: step.entries })
  }
}
