import type { SessionChange } from '@dltech/atlas-protocol'

import { MemoryChangeFeed } from './memory-change-feed'
import { userSettingKey } from './memory-factory-tx'
import { prKey, type State } from './memory-state'
import type {
  InsertRoutineRunParams,
  PrStateRow,
  RoutineRow,
  SubscriptionLease,
  TrackingTarget,
} from '../../port'

export class MemoryTestControls {
  private lastHostId = 0
  readonly presentHosts = new Set<number>()
  readonly feed = new MemoryChangeFeed()

  constructor(private readonly stateOf: () => State) {}

  nextHostId(): number {
    this.lastHostId += 1
    return this.lastHostId
  }

  wakeCount(sessionId: string): number {
    return this.stateOf().notifications.filter((id) => id === sessionId).length
  }

  onChange(listener: (change: SessionChange) => void): () => void {
    return this.feed.onChange(listener)
  }

  onGap(listener: () => void): () => void {
    return this.feed.onGap(listener)
  }

  setSessionDeleted(sessionId: string): void {
    const row = this.stateOf().sessions.get(sessionId)
    if (row !== undefined) row.deletedAt = new Date().toISOString()
  }

  setProject(params: { projectId: string; name: string; ownerUserId: string }): void {
    this.stateOf().projects.set(params.projectId, {
      name: params.name,
      ownerUserId: params.ownerUserId,
    })
  }

  setBacklogLimit(params: { projectId: string; limit: number }): void {
    const project = this.stateOf().projects.get(params.projectId)
    if (project !== undefined) project.backlogLimit = params.limit
  }

  setProjectRepos(params: { projectId: string; repos: string[] }): void {
    const project = this.stateOf().projects.get(params.projectId)
    if (project !== undefined) project.repos = params.repos
  }

  addAccessName(params: { projectId: string; name: string }): void {
    const held = this.stateOf().accessNames.get(params.projectId) ?? []
    this.stateOf().accessNames.set(params.projectId, [...held, params.name])
  }

  setUserSetting(params: { userId: string; key: string; value: string }): void {
    this.stateOf().userSettings.set(userSettingKey(params), params.value)
  }

  backlogChanges(projectId: string): number {
    return this.stateOf().backlogChanges.filter((id) => id === projectId).length
  }

  routineChanges(projectId: string): number {
    return this.stateOf().routineChanges.filter((id) => id === projectId).length
  }

  forgetSession(sessionId: string): void {
    this.stateOf().sessions.delete(sessionId)
  }

  setPrState(row: PrStateRow): void {
    this.stateOf().prStates.set(prKey(row), { ...row })
  }

  setRoutine(row: RoutineRow): void {
    this.stateOf().routines.set(row.routineId, { ...row })
  }

  routineRuns(routineId: string): InsertRoutineRunParams[] {
    return this.stateOf()
      .routineRuns.filter((run) => run.routineId === routineId)
      .map((run) => ({ ...run }))
  }

  subscriptionLeases(): Array<SubscriptionLease & { expiresAt: string }> {
    return [...this.stateOf().subscriptionLeases.values()].map((lease) => ({ ...lease }))
  }

  trackingTargets(): TrackingTarget[] {
    return [...this.stateOf().trackingTargets.values()].map((target) => ({ ...target }))
  }

  changesOf(sessionId: string): SessionChange[] {
    return this.feed.changesOf(sessionId)
  }
}
