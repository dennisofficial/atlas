import type { Tx } from '@dltech/atlas-db'

import type { PullRequestTx } from '../pull-request-port'
import type { SubscriptionTx } from '../subscription-port'
import {
  lockPullRequestHeadsIn,
  lockPullRequestsIn,
  openPullRequestsOfBranchesIn,
  pullRequestStateIn,
} from './postgres-pull-requests'
import {
  deleteSubscriptionLeaseIn,
  deleteSubscriptionRowIfEndedBeforeIn,
  deleteSubscriptionRowIn,
  findSubscriptionIn,
  insertSubscriptionRowIn,
  lockSubscriptionKeyIn,
  readSessionSubscriptionRowsIn,
  readSubscriptionIn,
  updateSubscriptionRowIn,
  upsertSubscriptionLeaseIn,
} from './postgres-subscriptions'
import { releasePullRequestTrackingIn, upsertTrackingTargetIn } from './postgres-tracking-targets'
import {
  insertSessionBranchesIn,
  insertSessionPullRequestsIn,
  readTrackedPullRequestsIn,
  sessionsTrackingHeadIn,
  sessionsTrackingPullRequestIn,
} from './postgres-views'

export const pullRequestTxOf = (tx: Tx): PullRequestTx => ({
  async insertSessionBranches(rows) {
    await insertSessionBranchesIn({ tx, rows })
  },
  async insertSessionPullRequests(rows) {
    await insertSessionPullRequestsIn({ tx, rows })
  },
  async sessionsTrackingHead(head) {
    return sessionsTrackingHeadIn({ tx, ...head })
  },
  async sessionsTrackingPullRequest(pullRequest) {
    return sessionsTrackingPullRequestIn({ tx, ...pullRequest })
  },
  async readTrackedPullRequests(sessionIds) {
    return readTrackedPullRequestsIn({ tx, sessionIds })
  },
  async upsertTrackingTarget(params) {
    await upsertTrackingTargetIn({ tx, ...params })
  },
  async releasePullRequestTracking(params) {
    await releasePullRequestTrackingIn({ tx, ...params })
  },
  async lockPullRequests(repo) {
    await lockPullRequestsIn({ tx, repo })
  },
  async lockPullRequestHeads(heads) {
    await lockPullRequestHeadsIn({ tx, heads })
  },
  async readPullRequestState(pullRequest) {
    return pullRequestStateIn({ tx, ...pullRequest })
  },
  async openPullRequestsOfBranches(params) {
    return openPullRequestsOfBranchesIn({ tx, ...params })
  },
})

export const subscriptionTxOf = (tx: Tx): SubscriptionTx => ({
  async upsertSubscriptionLease(params) {
    await upsertSubscriptionLeaseIn({ tx, ...params })
  },
  async deleteSubscriptionLease(params) {
    return deleteSubscriptionLeaseIn({ tx, ...params })
  },
  async findSubscription(key) {
    return findSubscriptionIn({ tx, key })
  },
  async readSubscription(subscriptionId) {
    return readSubscriptionIn({ tx, subscriptionId })
  },
  async readSessionSubscriptionRows(sessionId) {
    return readSessionSubscriptionRowsIn({ tx, sessionId })
  },
  async insertSubscriptionRow(row) {
    return insertSubscriptionRowIn({ tx, row })
  },
  async lockSubscriptionKey(key) {
    await lockSubscriptionKeyIn({ tx, key })
  },
  async updateSubscriptionRow(params) {
    return updateSubscriptionRowIn({ tx, ...params })
  },
  async deleteSubscriptionRow(subscriptionId) {
    return deleteSubscriptionRowIn({ tx, subscriptionId })
  },
  async deleteSubscriptionRowIfEndedBefore(params) {
    return deleteSubscriptionRowIfEndedBeforeIn({ tx, ...params })
  },
})
