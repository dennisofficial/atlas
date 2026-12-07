export const KEEP_WARM_AFTER_MS = 4 * 60 * 60_000
export const KEEP_WARM_MAX_PER_RUN = 60
export const KEEP_WARM_HOLD_MS = 30_000

export type KeepWarmInstance = {
  id: string
  status: string
  sleptAtMs: number | null
  podSessionId: string | undefined
}

export type KeepWarmLease = {
  epoch: number
  holderHostId: number | null
  wantsHolder: boolean
  holdUntilMs: number | null
  retryAfterMs: number | null
}

export type KeepWarmSession = {
  sessionId: string
  podSessionId: string
  sandboxInstanceId: string | null
  live: boolean
  nextInboxId: number
  lease: KeepWarmLease | null
}

/** What the fence compares per session; `epoch` is null for a session with no lease row. */
export type KeepWarmFenceEntry = { epoch: number | null; nextInboxId: number }

/** What the fence reads per session under its locks; a missing session has no entry. */
export type KeepWarmFenceNow = { nextInboxId: number; lease: KeepWarmLease | null }

export type KeepWarmTarget = {
  instanceId: string
  podSessionId: string
  sleptForMs: number
  fence: ReadonlyMap<string, KeepWarmFenceEntry>
}

export const keepWarmHeldOf = (args: { lease: KeepWarmLease | null; nowMs: number }): boolean => {
  const lease = args.lease
  if (lease === null) return false
  if (lease.holderHostId !== null || lease.wantsHolder) return true
  if (lease.retryAfterMs !== null && lease.retryAfterMs > args.nowMs) return true
  return lease.holdUntilMs !== null && lease.holdUntilMs > args.nowMs
}

export const keepWarmFenceHolds = (args: {
  planned: ReadonlyMap<string, KeepWarmFenceEntry>
  current: ReadonlyMap<string, KeepWarmFenceNow>
  nowMs: number
}): boolean => {
  for (const [sessionId, planned] of args.planned) {
    const current = args.current.get(sessionId)
    if (current === undefined || current.nextInboxId !== planned.nextInboxId) return false
    if ((current.lease?.epoch ?? null) !== planned.epoch) return false
    if (keepWarmHeldOf({ lease: current.lease, nowMs: args.nowMs })) return false
  }
  return true
}

const sessionsByPodOf = (
  sessions: readonly KeepWarmSession[],
): ReadonlyMap<string, KeepWarmSession[]> => {
  const byPod = new Map<string, KeepWarmSession[]>()
  for (const session of sessions) {
    const podSessions = byPod.get(session.podSessionId) ?? []
    podSessions.push(session)
    byPod.set(session.podSessionId, podSessions)
  }
  return byPod
}

const fenceOf = (sessions: readonly KeepWarmSession[]): ReadonlyMap<string, KeepWarmFenceEntry> =>
  new Map(
    sessions.map((session) => [
      session.sessionId,
      { epoch: session.lease?.epoch ?? null, nextInboxId: session.nextInboxId },
    ]),
  )

export const planKeepWarm = (args: {
  instances: readonly KeepWarmInstance[]
  sessions: readonly KeepWarmSession[]
  nowMs: number
  afterMs?: number | undefined
  limit?: number | undefined
}): KeepWarmTarget[] => {
  const afterMs = args.afterMs ?? KEEP_WARM_AFTER_MS
  const byPod = sessionsByPodOf(args.sessions)
  const targets: KeepWarmTarget[] = []
  for (const instance of args.instances) {
    if (instance.status !== 'sleeping') continue
    if (instance.sleptAtMs === null || instance.podSessionId === undefined) continue
    const sleptForMs = args.nowMs - instance.sleptAtMs
    if (sleptForMs < afterMs) continue
    const podSessions = byPod.get(instance.podSessionId) ?? []
    if (!podSessions.some((session) => session.live)) continue
    if (!podSessions.some((session) => session.sandboxInstanceId === instance.id)) continue
    if (podSessions.some((session) => keepWarmHeldOf({ lease: session.lease, nowMs: args.nowMs })))
      continue
    targets.push({
      instanceId: instance.id,
      podSessionId: instance.podSessionId,
      sleptForMs,
      fence: fenceOf(podSessions),
    })
  }
  return targets
    .sort((a, b) => b.sleptForMs - a.sleptForMs)
    .slice(0, args.limit ?? KEEP_WARM_MAX_PER_RUN)
}
