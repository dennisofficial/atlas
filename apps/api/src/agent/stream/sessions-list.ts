import { emptyDigestTimings } from '@dltech/atlas-control'
import { logFieldsOf } from '@dltech/atlas-observability'
import type {
  BacklogChanged,
  RoutinesChanged,
  SessionChange,
  SessionSummary,
} from '@dltech/atlas-protocol'

import { digestTimingProperties } from '../analytics/digest-timings'
import { EChangeScope, scopeOfChange, widerScope } from './change-scope'
import { entryOf, type SessionEntry } from './session-entry'
import type { FollowDeps } from './follow-types'
import type { SessionsSubscription } from './sessions-subscription'

const SNAPSHOT_LIMIT = 100
const OWNER_CACHE_MAX = 10_000
const ENTRY_CACHE_MAX = 2_000

type Owner = { userId: string; projectId: string | null }
type Deadline = { userId: string; handle: unknown }
type Inflight = { pending: EChangeScope | undefined }

export class SessionsListIndex {
  private readonly subscriptions = new Set<SessionsSubscription>()
  private readonly owners = new Map<string, Owner>()
  private readonly entries = new Map<string, SessionEntry>()
  private readonly inflight = new Map<string, Inflight>()
  private readonly deadlines = new Map<string, Deadline>()

  constructor(private readonly deps: FollowDeps) {}

  add(subscription: SessionsSubscription): void {
    this.subscriptions.add(subscription)
  }

  remove(subscription: SessionsSubscription): void {
    this.subscriptions.delete(subscription)
    const { userId } = subscription
    if ([...this.subscriptions].some((other) => other.userId === userId)) return
    for (const [sessionId, deadline] of [...this.deadlines]) {
      if (deadline.userId === userId) this.clearDeadline(sessionId)
    }
    for (const [sessionId, entry] of [...this.entries]) {
      if (entry.userId === userId) this.entries.delete(sessionId)
    }
  }

  async readSnapshot(subscription: SessionsSubscription): Promise<SessionSummary[]> {
    const startedAt = performance.now()
    const timings = emptyDigestTimings()
    const digests = await this.deps.plane.listSessionDigests({
      userId: subscription.userId,
      projectId: subscription.projectId,
      limit: SNAPSHOT_LIMIT,
      withView: true,
      timings,
    })
    const durationMs = Math.round(performance.now() - startedAt)
    this.deps.log?.info({
      source: 'stream',
      data: { rows: digests.length, durationMs, ...timings },
      message: 'sessions snapshot',
    })
    this.deps.analytics?.capture({
      userId: subscription.userId,
      event: 'sessions_list_timed',
      properties: {
        source: 'stream',
        rows: digests.length,
        duration_ms: durationMs,
        ...digestTimingProperties(timings),
      },
    })
    const now = this.deps.timers.now()
    return digests.map((digest) => {
      const entry = entryOf({ digest, now })
      this.remember({ sessionId: digest.sessionId, entry })
      return entry.row
    })
  }

  handleChange(change: SessionChange): void {
    if (this.subscriptions.size === 0) return
    const scope = scopeOfChange(change)
    if (scope === EChangeScope.None) return
    void this.request({ sessionId: change.sessionId, scope })
  }

  handleProjectsChanged(userId: string): void {
    for (const subscription of [...this.subscriptions]) {
      if (subscription.userId === userId) subscription.projectsChanged()
    }
  }

  handleBacklogChanged({ userId, projectId }: BacklogChanged): void {
    for (const subscription of [...this.subscriptions]) {
      if (subscription.userId !== userId || !subscription.matches(projectId)) continue
      subscription.backlogChanged(projectId)
    }
  }

  handleRoutinesChanged({ userId, projectId }: RoutinesChanged): void {
    for (const subscription of [...this.subscriptions]) {
      if (subscription.userId !== userId || !subscription.matches(projectId)) continue
      subscription.routinesChanged(projectId)
    }
  }

  handleGap(): void {
    this.entries.clear()
    for (const subscription of [...this.subscriptions]) void subscription.resnap()
  }

  refresh(sessionId: string): Promise<void> {
    return this.request({ sessionId, scope: EChangeScope.Full })
  }

  private async request(args: { sessionId: string; scope: EChangeScope }): Promise<void> {
    const { sessionId } = args
    if (this.subscriptions.size === 0) return
    const running = this.inflight.get(sessionId)
    if (running !== undefined) {
      running.pending = widerScope({ current: running.pending, next: args.scope })
      return
    }
    const state: Inflight = { pending: args.scope }
    this.inflight.set(sessionId, state)
    try {
      while (state.pending !== undefined) {
        const scope = state.pending
        state.pending = undefined
        const owner = await this.ownerOf(sessionId)
        if (owner === undefined) {
          this.entries.delete(sessionId)
          return
        }
        const targets = this.targetsOf(owner)
        if (targets.length === 0) this.entries.delete(sessionId)
        else await this.recompute({ sessionId, owner, targets, scope })
      }
    } catch (error) {
      this.entries.delete(sessionId)
      this.deps.log?.error({
        source: 'stream',
        data: { sessionId },
        message: 'sessions refresh failed',
        ...logFieldsOf({ error }),
      })
    } finally {
      this.inflight.delete(sessionId)
    }
  }

  fail(args: { error: unknown; targets: readonly SessionsSubscription[] }): void {
    this.deps.log?.error({
      source: 'stream',
      message: 'sessions subscription failed',
      ...logFieldsOf({ error: args.error }),
    })
    for (const target of [...args.targets]) target.fail()
  }

  close(): void {
    for (const sessionId of [...this.deadlines.keys()]) this.clearDeadline(sessionId)
    this.subscriptions.clear()
    this.owners.clear()
    this.entries.clear()
  }

  private async recompute(args: {
    sessionId: string
    owner: Owner
    targets: readonly SessionsSubscription[]
    scope: EChangeScope
  }): Promise<void> {
    if (args.scope === EChangeScope.PullRequest && (await this.mergePullRequest(args))) return
    const [digest] = await this.deps.plane.listSessionDigests({
      userId: args.owner.userId,
      sessionId: args.sessionId,
      limit: 1,
      withView: true,
    })
    if (digest === undefined) {
      this.clearDeadline(args.sessionId)
      this.entries.delete(args.sessionId)
      for (const target of args.targets) target.absent(args.sessionId)
      return
    }
    const entry = entryOf({ digest, now: this.deps.timers.now() })
    this.remember({ sessionId: args.sessionId, entry })
    for (const target of args.targets) target.apply(entry)
  }

  private async mergePullRequest(args: {
    sessionId: string
    targets: readonly SessionsSubscription[]
  }): Promise<boolean> {
    if (this.entries.get(args.sessionId)?.row.pullRequest === undefined) return false
    const pullRequest = await this.deps.plane.readDigestPullRequest({ sessionId: args.sessionId })
    const current = this.entries.get(args.sessionId)
    if (current === undefined || current.row.pullRequest === undefined) return false
    const merged: SessionEntry = { ...current, row: { ...current.row, pullRequest } }
    this.setEntry({ sessionId: args.sessionId, entry: merged })
    for (const target of args.targets) target.apply(merged)
    return true
  }

  private setEntry(args: { sessionId: string; entry: SessionEntry }): void {
    if (this.entries.size >= ENTRY_CACHE_MAX && !this.entries.has(args.sessionId)) {
      const oldest = this.entries.keys().next().value
      if (oldest !== undefined) this.entries.delete(oldest)
    }
    this.entries.set(args.sessionId, args.entry)
  }

  private targetsOf(owner: Owner): SessionsSubscription[] {
    return [...this.subscriptions].filter(
      (subscription) =>
        subscription.userId === owner.userId && subscription.matches(owner.projectId),
    )
  }

  private async ownerOf(sessionId: string): Promise<Owner | undefined> {
    const cached = this.owners.get(sessionId)
    if (cached !== undefined) return cached
    const session = await this.deps.plane.readSession({ sessionId })
    if (session === undefined) return undefined
    const owner = { userId: session.userId, projectId: session.projectId }
    this.cacheOwner({ sessionId, owner })
    return owner
  }

  private remember(args: { sessionId: string; entry: SessionEntry }): void {
    const { entry, sessionId } = args
    this.cacheOwner({ sessionId, owner: { userId: entry.userId, projectId: entry.projectId } })
    this.setEntry({ sessionId, entry })
    this.clearDeadline(sessionId)
    if (entry.namingEndsAt === undefined) return
    const delay = Math.max(0, entry.namingEndsAt - this.deps.timers.now())
    const handle = this.deps.timers.setTimeout(() => {
      this.deadlines.delete(sessionId)
      void this.refresh(sessionId)
    }, delay)
    this.deadlines.set(sessionId, { userId: entry.userId, handle })
  }

  private cacheOwner(args: { sessionId: string; owner: Owner }): void {
    if (this.owners.size >= OWNER_CACHE_MAX && !this.owners.has(args.sessionId)) {
      const oldest = this.owners.keys().next().value
      if (oldest !== undefined) this.owners.delete(oldest)
    }
    this.owners.set(args.sessionId, args.owner)
  }

  private clearDeadline(sessionId: string): void {
    const deadline = this.deadlines.get(sessionId)
    if (deadline === undefined) return
    this.deps.timers.clearTimeout(deadline.handle)
    this.deadlines.delete(sessionId)
  }
}
