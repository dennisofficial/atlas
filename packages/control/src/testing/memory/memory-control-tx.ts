import type { ControlTx } from '../../port'
import { backlogTxOf } from './memory-backlog-tx'
import { checkpointTxOf } from './memory-checkpoint-tx'
import { claimNeedingIn } from './memory-claim-next'
import { contentTxOf } from './memory-content-tx'
import { factoryTxOf } from './memory-factory-tx'
import {
  allocateInboxIdIn,
  deleteInboxEntryIn,
  firstUnconsumedMessagesIn,
  insertInboxEntryIn,
  markInboxConsumedIn,
  readInboxEntriesIn,
  readInboxEntryIn,
  recentInboxEntriesIn,
} from './memory-inbox'
import { leasesHeldByIn, readLeaseIn, readLeasesIn, writeLeaseIn } from './memory-leases'
import {
  claimEffectReceiptIn,
  completeEffectReceiptIn,
  readEffectReceiptIn,
} from './memory-receipts'
import {
  advanceRoutineIn,
  deleteRoutineIn,
  insertRoutineIn,
  insertRoutineRunIn,
  lockRoutineIn,
  readRoutineIn,
  updateRoutineIn,
} from './memory-routines'
import { sessionTxOf } from './memory-session-tx'
import { mcpTaskTxOf } from './memory-mcp-task-tx'
import { routineKpiTxOf } from './memory-routine-kpi-tx'
import { threadTxOf } from './memory-thread-tx'
import { pullRequestTxOf, subscriptionTxOf } from './memory-tracking-tx'
import type { MemoryTxScope } from './memory-tx-scope'

const leaseTxOf = ({ state, presentHosts }: MemoryTxScope) =>
  ({
    async readLease(sessionId) {
      return readLeaseIn({ state, sessionId })
    },
    async readLeases(sessionIds) {
      return readLeasesIn({ state, sessionIds })
    },
    async leasesHeldBy(params) {
      return leasesHeldByIn({ state, ...params })
    },
    async lockLease(sessionId) {
      return readLeaseIn({ state, sessionId })
    },
    async shareLease(sessionId) {
      return readLeaseIn({ state, sessionId })
    },
    async writeLease(params) {
      return writeLeaseIn({ state, ...params })
    },
    async claimNeeding(params) {
      return claimNeedingIn({ state, presentHosts, ...params })
    },
    async hostPresent(hostId) {
      return presentHosts.has(hostId)
    },
    async hostsPresent(hostIds) {
      return new Set(hostIds.filter((hostId) => presentHosts.has(hostId)))
    },
  }) satisfies Partial<ControlTx>

const inboxTxOf = ({ state, pending }: MemoryTxScope) =>
  ({
    async allocateInboxId(sessionId) {
      return allocateInboxIdIn({ state, sessionId })
    },
    async insertInboxEntry(entry) {
      insertInboxEntryIn({ state, entry })
    },
    async readInboxEntry(params) {
      return readInboxEntryIn({ state, ...params })
    },
    async markInboxConsumed(params) {
      return markInboxConsumedIn({ state, ...params })
    },
    async deleteInboxEntry(params) {
      return deleteInboxEntryIn({ state, ...params })
    },
    async readInboxEntries(params) {
      return readInboxEntriesIn({ state, ...params })
    },
    async firstUnconsumedMessages(params) {
      return firstUnconsumedMessagesIn({ state, ...params })
    },
    async recentInboxEntries(params) {
      return recentInboxEntriesIn({ state, ...params })
    },
    async notifyWake(sessionId) {
      state.notifications.push(sessionId)
    },
    async announce(change) {
      pending.push({ ...change })
    },
    async announceAll(changes) {
      for (const change of changes) pending.push({ ...change })
    },
  }) satisfies Partial<ControlTx>

const routineTxOf = ({ state }: MemoryTxScope) =>
  ({
    async lockRoutine(routineId) {
      return lockRoutineIn({ state, routineId })
    },
    async readRoutine(routineId) {
      return readRoutineIn({ state, routineId })
    },
    async advanceRoutine(params) {
      return advanceRoutineIn({ state, ...params })
    },
    async insertRoutineRun(params) {
      await insertRoutineRunIn({ state, ...params })
    },
    async insertRoutine(row) {
      await insertRoutineIn({ state, row })
    },
    async updateRoutine(row) {
      await updateRoutineIn({ state, row })
    },
    async deleteRoutine(routineId) {
      await deleteRoutineIn({ state, routineId })
    },
  }) satisfies Partial<ControlTx>

const receiptTxOf = ({ state }: MemoryTxScope) =>
  ({
    async claimEffectReceipt(params) {
      return claimEffectReceiptIn({ state, ...params })
    },
    async readEffectReceipt(params) {
      return readEffectReceiptIn({ state, ...params })
    },
    async completeEffectReceipt(params) {
      completeEffectReceiptIn({ state, ...params })
    },
  }) satisfies Partial<ControlTx>

export const controlTxOf = (scope: MemoryTxScope): ControlTx => ({
  ...sessionTxOf(scope),
  ...threadTxOf(scope),
  ...contentTxOf(scope),
  ...checkpointTxOf(scope),
  ...pullRequestTxOf(scope),
  ...subscriptionTxOf(scope),
  ...mcpTaskTxOf(scope),
  ...backlogTxOf(scope),
  ...routineKpiTxOf(scope),
  ...factoryTxOf(scope),
  ...leaseTxOf(scope),
  ...inboxTxOf(scope),
  ...routineTxOf(scope),
  ...receiptTxOf(scope),
})
