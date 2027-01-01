import {
  type BacklogActor,
  type BacklogChange,
  type BacklogItem,
  type BacklogStep,
  claimBacklogItem,
  EBacklogActor,
  EBacklogState,
  stepBacklogItem,
} from '..'

export const T0 = '2027-01-01T10:00:00.000Z'
export const T1 = '2027-01-01T11:00:00.000Z'

export const OPERATOR: BacklogActor = { kind: EBacklogActor.Operator }
export const GITHUB: BacklogActor = { kind: EBacklogActor.Github }
export const ATLAS: BacklogActor = { kind: EBacklogActor.Atlas }
export const sessionActor = (sessionId: string): BacklogActor => ({
  kind: EBacklogActor.Session,
  sessionId,
})

export const itemOf = (over: Partial<BacklogItem> = {}): BacklogItem => ({
  projectId: 'project-1',
  number: 1,
  title: 'Flaky sweep spec',
  routineId: null,
  problem: 'the spec waits on a real clock',
  evidence: 'apps/trigger/src/sweep.spec.ts:40',
  report: '',
  position: 1024,
  state: EBacklogState.Found,
  reason: null,
  basis: null,
  sessionId: null,
  claimedAt: null,
  foundBySessionId: null,
  lastSessionId: null,
  area: [],
  pullRequest: null,
  decision: null,
  createdAt: T0,
  updatedAt: T0,
  closedAt: null,
  ...over,
})

export const heldBy = (sessionId: string, over: Partial<BacklogItem> = {}): BacklogItem =>
  itemOf({ state: EBacklogState.InProgress, sessionId, claimedAt: T0, ...over })

export const claim = (args: {
  item: BacklogItem
  sessionId: string
  area?: readonly string[]
  others?: readonly BacklogItem[]
  limit?: number
}): BacklogStep =>
  claimBacklogItem({
    item: args.item,
    sessionId: args.sessionId,
    area: args.area,
    board: { others: args.others ?? [], limit: args.limit ?? null },
    by: sessionActor(args.sessionId),
    at: T1,
  })

export const claimed = (args: Parameters<typeof claim>[0]): Extract<BacklogStep, { ok: true }> => {
  const result = claim(args)
  if (!result.ok) throw new Error(`refused: ${result.refusal.kind}`)
  return result
}

export const step = (args: {
  item: BacklogItem
  change: BacklogChange
  by?: BacklogActor
}): BacklogStep =>
  stepBacklogItem({ item: args.item, change: args.change, by: args.by ?? OPERATOR, at: T1 })

export const stepped = (args: Parameters<typeof step>[0]): Extract<BacklogStep, { ok: true }> => {
  const result = step(args)
  if (!result.ok) throw new Error(`refused: ${result.refusal.kind}`)
  return result
}
