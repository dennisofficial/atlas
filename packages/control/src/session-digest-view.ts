import {
  checkoutsOf,
  initialSessionViewState,
  queuedSinceOfInbox,
  sessionViewOf,
  type PluginViewFold,
  type SessionViewState,
} from '@dltech/atlas-core'
import { sessionSandboxStatusSchema } from '@dltech/atlas-protocol'

import type { LeaseOps } from './lease-ops'
import { decodeViewState } from './session-view-codec'
import type {
  ControlDigestView,
  ControlSessionDigest,
  ControlTx,
  SessionDigestRow,
  SessionViewRow,
  ThreadRow,
  TrackedPullRequestRow,
} from './port'
import { usableState } from './session-view-ops'
import { messageAfterFailureIn } from './session-view-read'

export type DigestPhases = {
  transactionMs: number
  digestRowsMs: number
  threadsMs: number
  viewsMs: number
  leasesMs: number
  pullRequestsMs: number
  rowsMs: number
}

export type DigestTimings = {
  phases: DigestPhases
  staleRows: number
}

export const emptyDigestTimings = (): DigestTimings => ({
  phases: {
    transactionMs: 0,
    digestRowsMs: 0,
    threadsMs: 0,
    viewsMs: 0,
    leasesMs: 0,
    pullRequestsMs: 0,
    rowsMs: 0,
  },
  staleRows: 0,
})

export const markDigestPhase = (
  timings: DigestTimings | undefined,
  phase: keyof DigestPhases,
  startedAt: number,
): void => {
  if (timings === undefined) return
  timings.phases[phase] = Math.round(performance.now() - startedAt)
}

export type StaleDigestView = { sessionId: string; threadId: string }

export type DigestViewsRead = {
  digests: ControlSessionDigest[]
  stale: StaleDigestView[]
}

const currentStateOf = (args: {
  view: SessionViewRow | undefined
  thread: ThreadRow | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): SessionViewState | undefined => {
  if (args.thread === undefined) return undefined
  if (args.view !== undefined && args.view.threadId !== args.thread.threadId) return undefined
  const cached = usableState({ view: args.view, pluginViews: args.pluginViews })
  if (cached !== undefined && cached.at >= args.thread.headSeq) return cached
  return args.thread.headSeq === 0 ? initialSessionViewState : undefined
}

const storedStateOf = (args: {
  row: SessionDigestRow
  view: SessionViewRow | undefined
}): SessionViewState | undefined => {
  const { view } = args
  if (view === undefined || view.threadId !== args.row.mainThreadId) return undefined
  const state = decodeViewState(view.state)
  return state?.at === view.atSeq ? state : undefined
}

const staleViewsOf = (args: {
  rows: readonly SessionDigestRow[]
  threads: ReadonlyMap<string, ThreadRow>
  views: ReadonlyMap<string, SessionViewRow>
  pluginViews?: readonly PluginViewFold[] | undefined
}): StaleDigestView[] =>
  args.rows.flatMap((row) => {
    const thread = args.threads.get(row.mainThreadId)
    if (thread === undefined) return []
    const view = args.views.get(row.sessionId)
    if (currentStateOf({ view, thread, pluginViews: args.pluginViews }) !== undefined) return []
    return [{ sessionId: row.sessionId, threadId: row.mainThreadId }]
  })

const sandboxOf = (row: SessionDigestRow): ControlDigestView['sandbox'] => {
  const parsed = sessionSandboxStatusSchema.safeParse({
    status: row.sandboxStatus,
    at: row.sandboxStatusAt,
  })
  return parsed.success ? parsed.data : null
}

export const pullRequestViewOf = (
  row: TrackedPullRequestRow | undefined,
): ControlDigestView['pullRequest'] =>
  row === undefined
    ? null
    : {
        repo: row.repo,
        number: row.number,
        url: row.url,
        state: row.state.state,
        checks: row.state.checks,
        mergeable: row.state.mergeable,
        mergeQueued: row.state.mergeQueued,
        autoMerge: row.state.autoMerge,
      }

export const digestStatusOf = (args: {
  state: SessionViewState
  live: boolean
  queuedSince: string | null
  now: string
}): ControlDigestView['status'] =>
  sessionViewOf({
    state: args.state,
    live: args.live,
    queuedSince: args.queuedSince,
    messageAfterFailure: messageAfterFailureIn({ state: args.state }),
    now: args.now,
  }).status

type DigestViewInput = {
  state: SessionViewState
  live: boolean
  queuedSince: string | null
  pullRequest: TrackedPullRequestRow | undefined
  sandbox: ControlDigestView['sandbox']
  now: string
}

const digestViewOf = (args: DigestViewInput): ControlDigestView => {
  return {
    status: digestStatusOf(args),
    primaryBranch: checkoutsOf(args.state.checkouts).primary?.branch ?? null,
    pullRequest: pullRequestViewOf(args.pullRequest),
    sandbox: args.sandbox,
  }
}

const viewIfReadable = (args: DigestViewInput): ControlDigestView | null => {
  try {
    return digestViewOf(args)
  } catch {
    return null
  }
}

export const withDigestViews = async (args: {
  tx: ControlTx
  leases: LeaseOps
  rows: readonly SessionDigestRow[]
  now: string
  withView: boolean
  timings?: DigestTimings | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
}): Promise<DigestViewsRead> => {
  const { tx, rows } = args
  if (!args.withView || rows.length === 0) {
    return { digests: rows.map((row) => ({ ...row, view: null })), stale: [] }
  }
  const stats = args.timings ?? emptyDigestTimings()
  const threadIds = [...new Set(rows.map((row) => row.mainThreadId))]
  const sessionIds = rows.map((row) => row.sessionId)
  let startedAt = performance.now()
  const threads = new Map((await tx.readThreads(threadIds)).map((row) => [row.threadId, row]))
  markDigestPhase(stats, 'threadsMs', startedAt)
  startedAt = performance.now()
  const views = new Map((await tx.readSessionViews(sessionIds)).map((row) => [row.sessionId, row]))
  markDigestPhase(stats, 'viewsMs', startedAt)
  const stale = staleViewsOf({ rows, threads, views, pluginViews: args.pluginViews })
  startedAt = performance.now()
  const leases = await args.leases.currentLeasesIn({ tx, sessionIds })
  markDigestPhase(stats, 'leasesMs', startedAt)
  startedAt = performance.now()
  const queuedSince = new Map(
    (await tx.firstUnconsumedMessages({ sessionIds })).map((entry) => [
      entry.sessionId,
      queuedSinceOfInbox([entry]),
    ]),
  )
  const pullRequests = new Map<string, TrackedPullRequestRow[]>()
  for (const row of await tx.readTrackedPullRequests(sessionIds)) {
    const list = pullRequests.get(row.sessionId)
    if (list === undefined) pullRequests.set(row.sessionId, [row])
    else list.push(row)
  }
  markDigestPhase(stats, 'pullRequestsMs', startedAt)

  const loopStartedAt = performance.now()
  const digests: ControlSessionDigest[] = []
  for (const row of rows) {
    const viewRow = views.get(row.sessionId)
    const thread = threads.get(row.mainThreadId)
    const current = currentStateOf({ view: viewRow, thread, pluginViews: args.pluginViews })
    const state =
      current ?? (thread === undefined ? undefined : storedStateOf({ row, view: viewRow }))
    if (state === undefined) {
      digests.push({ ...row, view: null })
      continue
    }
    const input: DigestViewInput = {
      state,
      live: leases.get(row.sessionId)?.live ?? false,
      queuedSince: queuedSince.get(row.sessionId) ?? null,
      pullRequest: pullRequests.get(row.sessionId)?.[0],
      sandbox: sandboxOf(row),
      now: args.now,
    }
    const view = current === undefined ? viewIfReadable(input) : digestViewOf(input)
    digests.push({ ...row, view })
  }
  stats.phases.rowsMs = Math.round(performance.now() - loopStartedAt)
  stats.staleRows = stale.length
  return { digests, stale }
}
