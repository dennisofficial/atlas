import { normalizedPrRepo } from '@dltech/atlas-core'

import type { PullRequestTx, SubscriptionTx } from '../../port'
import { subscriptionLeaseKey } from './memory-state'
import {
  deleteSubscriptionRowIfEndedBeforeIn,
  deleteSubscriptionRowIn,
  findSubscriptionIn,
  insertSubscriptionRowIn,
  readSessionSubscriptionRowsIn,
  readSubscriptionIn,
  releasePullRequestTrackingIn,
  updateSubscriptionRowIn,
  upsertTrackingTargetIn,
} from './memory-subscriptions'
import type { MemoryTxScope } from './memory-tx-scope'
import {
  insertSessionBranchesIn,
  insertSessionPullRequestsIn,
  openPullRequestsOfBranchesIn,
  prStateOf,
  readTrackedPullRequestsIn,
  sessionsTrackingHeadIn,
  sessionsTrackingPullRequestIn,
} from './memory-views'

export const pullRequestTxOf = ({ state }: MemoryTxScope): PullRequestTx => ({
  async insertSessionBranches(rows) {
    insertSessionBranchesIn({ state, rows })
  },
  async insertSessionPullRequests(rows) {
    insertSessionPullRequestsIn({ state, rows })
  },
  async sessionsTrackingHead(head) {
    return sessionsTrackingHeadIn({ state, head })
  },
  async sessionsTrackingPullRequest(pullRequest) {
    return sessionsTrackingPullRequestIn({ state, pullRequest })
  },
  async readTrackedPullRequests(sessionIds) {
    return readTrackedPullRequestsIn({ state, sessionIds })
  },
  async upsertTrackingTarget(target) {
    upsertTrackingTargetIn({ state, target })
  },
  async releasePullRequestTracking(params) {
    releasePullRequestTrackingIn({ state, ...params })
  },
  async lockPullRequests() {},
  async lockPullRequestHeads() {},
  async readPullRequestState({ repo, number }) {
    return prStateOf({ state, key: { repo: normalizedPrRepo(repo), number } })?.state
  },
  async openPullRequestsOfBranches(params) {
    return openPullRequestsOfBranchesIn({ state, ...params })
  },
})

export const subscriptionTxOf = ({ state }: MemoryTxScope): SubscriptionTx => ({
  async upsertSubscriptionLease(params) {
    state.subscriptionLeases.set(subscriptionLeaseKey(params), {
      ...params,
      events: [...params.events],
    })
  },
  async deleteSubscriptionLease(params) {
    return state.subscriptionLeases.delete(subscriptionLeaseKey(params))
  },
  async lockSubscriptionKey() {},
  async findSubscription(key) {
    return findSubscriptionIn({ state, key })
  },
  async readSubscription(subscriptionId) {
    return readSubscriptionIn({ state, subscriptionId })
  },
  async readSessionSubscriptionRows(sessionId) {
    return readSessionSubscriptionRowsIn({ state, sessionId })
  },
  async insertSubscriptionRow(row) {
    return insertSubscriptionRowIn({ state, row })
  },
  async updateSubscriptionRow(params) {
    return updateSubscriptionRowIn({ state, ...params })
  },
  async deleteSubscriptionRow(subscriptionId) {
    return deleteSubscriptionRowIn({ state, subscriptionId })
  },
  async deleteSubscriptionRowIfEndedBefore(params) {
    return deleteSubscriptionRowIfEndedBeforeIn({ state, ...params })
  },
})
