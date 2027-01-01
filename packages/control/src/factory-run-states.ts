import { isFailedFactoryRun, type PluginViewFold, type SessionStatus } from '@dltech/atlas-core'
import type { FactoryRun } from '@dltech/atlas-protocol'

import type { ControlTx } from './port'
import type { RoutineRunRow } from './routine-rows'
import {
  currentStateOf,
  digestStatusOf,
  type StaleDigestView,
  storedStateOf,
} from './session-digest-view'

export type RunContext = {
  now: string
  pluginViews?: readonly PluginViewFold[] | undefined
}

export type LastRuns = {
  runs: ReadonlyMap<string, FactoryRun>
  stale: StaleDigestView[]
}

type SessionStatuses = {
  statuses: ReadonlyMap<string, SessionStatus>
  stale: StaleDigestView[]
}

const sessionStatusesIn = async (
  args: RunContext & { tx: ControlTx; sessionIds: readonly string[] },
): Promise<SessionStatuses> => {
  const { tx, pluginViews, now } = args
  const statuses = new Map<string, SessionStatus>()
  const stale: StaleDigestView[] = []
  if (args.sessionIds.length === 0) return { statuses, stale }
  const mains = await tx.readMainThreads(args.sessionIds)
  const read = await tx.readDigestViews({
    sessionIds: [...mains.keys()],
    threadIds: [...mains.values()],
  })
  const threads = new Map(read.threads.map((row) => [row.threadId, row]))
  const views = new Map(read.views.map((row) => [row.sessionId, row]))
  for (const [sessionId, threadId] of mains) {
    const thread = threads.get(threadId)
    if (thread === undefined) continue
    const view = views.get(sessionId)
    const current = currentStateOf({ view, thread, pluginViews })
    if (current === undefined) stale.push({ sessionId, threadId })
    const state = current ?? storedStateOf({ mainThreadId: threadId, view })
    if (state === undefined) continue
    const live = read.liveSessionIds.has(sessionId)
    const status = digestStatusOf({ state, live, openLink: false, queuedSince: null, now })
    statuses.set(sessionId, status)
  }
  return { statuses, stale }
}

const factoryRunOf = (args: {
  row: RoutineRunRow
  statuses: ReadonlyMap<string, SessionStatus>
}): FactoryRun => {
  const { id, at, outcome, reason, sessionId } = args.row
  const status = sessionId === null ? undefined : args.statuses.get(sessionId)
  const run = { runId: id, at, outcome, reason, sessionId, state: status?.state ?? null }
  if (reason !== null || !isFailedFactoryRun(run)) return run
  return { ...run, reason: status?.reason ?? null }
}

export const lastRunsIn = async (
  args: RunContext & { tx: ControlTx; routineIds: readonly string[] },
): Promise<LastRuns> => {
  const rows = await args.tx.latestRoutineRuns(args.routineIds)
  const sessionIds = rows.flatMap((row) => (row.sessionId === null ? [] : [row.sessionId]))
  const { statuses, stale } = await sessionStatusesIn({ ...args, sessionIds })
  const runs = new Map(rows.map((row) => [row.routineId, factoryRunOf({ row, statuses })]))
  return { runs, stale }
}
