import {
  claimEffectReceiptIn,
  completeEffectReceiptIn,
  readEffectReceiptIn,
  type Tx,
} from '@dltech/atlas-db'
import { jsonValueSchema } from '@dltech/atlas-core'

import type { BacklogTx } from '../backlog-port'
import type { CheckpointTx } from '../checkpoint-port'
import type { ContentTx } from '../content-port'
import type { FactoryTx } from '../factory-port'
import type { ControlTx } from '../port'
import type { McpTaskTx } from '../mcp-task-port'
import type { PullRequestTx } from '../pull-request-port'
import type { RoutineKpiTx } from '../routine-kpi-port'
import type { SessionTx } from '../session-port'
import type { SubscriptionTx } from '../subscription-port'
import type { ThreadTx } from '../thread-port'
import { backlogTxOf } from './postgres-backlog-tx'
import { checkpointTxOf } from './postgres-checkpoint-tx'
import { claimNeedingIn } from './postgres-claim-next'
import { contentTxOf } from './postgres-content-tx'
import { factoryTxOf } from './postgres-factory-tx'
import {
  allocateInboxIdIn,
  deleteInboxEntryIn,
  firstUnconsumedMessagesIn,
  insertInboxEntryIn,
  markInboxConsumedIn,
  readInboxEntriesIn,
  readInboxEntryIn,
  recentInboxEntriesIn,
} from './postgres-inbox'
import { writeLeaseIn } from './postgres-leases'
import { announceAllIn, announceIn, notifyWakeIn } from './postgres-notify'
import { hostPresentIn, hostsPresentIn } from './postgres-presence'
import {
  advanceRoutineIn,
  deleteRoutineIn,
  insertRoutineIn,
  insertRoutineRunIn,
  lockRoutineIn,
  readRoutineIn,
  updateRoutineIn,
} from './postgres-routines'
import { toLease } from './postgres-rows'
import { sessionTxOf } from './postgres-session-tx'
import { threadTxOf } from './postgres-thread-tx'
import { pullRequestTxOf, subscriptionTxOf } from './postgres-tracking-tx'
import { mcpTaskTxOf } from './postgres-mcp-task-tx'
import { routineKpiTxOf } from './postgres-routine-kpi-tx'

type CoordinationTx = Omit<
  ControlTx,
  | keyof SessionTx
  | keyof ThreadTx
  | keyof ContentTx
  | keyof CheckpointTx
  | keyof PullRequestTx
  | keyof SubscriptionTx
  | keyof McpTaskTx
  | keyof BacklogTx
  | keyof RoutineKpiTx
  | keyof FactoryTx
>

const leaseTxOf = (tx: Tx) =>
  ({
    async readLease(sessionId) {
      const row = await tx.orm.public.Lease.first({ sessionId })
      return row === null ? undefined : toLease(row)
    },
    async readLeases(sessionIds) {
      if (sessionIds.length === 0) return []
      const rows = await tx.orm.public.Lease.where((lease) =>
        lease.sessionId.in([...sessionIds]),
      ).all()
      return rows.map(toLease)
    },
    async leasesHeldBy(params) {
      const rows = await tx.orm.public.Lease.where({ holderHostId: params.hostId })
        .orderBy((l) => l.sessionId.asc())
        .limit(params.limit)
        .all()
      return rows.map(toLease)
    },
    async lockLease(sessionId) {
      const row = await tx.orm.public.Lease.where({ sessionId }).forNoKeyUpdate().first()
      return row === null ? undefined : toLease(row)
    },
    async shareLease(sessionId) {
      const row = await tx.orm.public.Lease.where({ sessionId }).forShare().first()
      return row === null ? undefined : toLease(row)
    },
    async claimNeeding(params) {
      return claimNeedingIn({ tx, ...params })
    },
    async writeLease(params) {
      return writeLeaseIn({ tx, ...params })
    },
    async hostPresent(hostId) {
      return hostPresentIn({ tx, hostId })
    },
    async hostsPresent(hostIds) {
      return hostsPresentIn({ tx, hostIds })
    },
  }) satisfies Partial<CoordinationTx>

const inboxTxOf = (tx: Tx) =>
  ({
    async allocateInboxId(sessionId) {
      return allocateInboxIdIn({ tx, sessionId })
    },
    async insertInboxEntry(entry) {
      await insertInboxEntryIn({ tx, entry })
    },
    async readInboxEntry(params) {
      return readInboxEntryIn({ tx, ...params })
    },
    async markInboxConsumed(params) {
      return markInboxConsumedIn({ tx, ...params })
    },
    async deleteInboxEntry(params) {
      return deleteInboxEntryIn({ tx, ...params })
    },
    async firstUnconsumedMessages(params) {
      return firstUnconsumedMessagesIn({ tx, ...params })
    },
    async recentInboxEntries(params) {
      return recentInboxEntriesIn({ tx, ...params })
    },
    async readInboxEntries(params) {
      return readInboxEntriesIn({ tx, ...params })
    },
    async notifyWake(sessionId) {
      await notifyWakeIn({ tx, sessionId })
    },
    async announce(change) {
      await announceIn({ tx, change })
    },
    async announceAll(changes) {
      await announceAllIn({ tx, changes })
    },
  }) satisfies Partial<CoordinationTx>

const coordinationTxOf = (tx: Tx): CoordinationTx => ({
  ...leaseTxOf(tx),
  ...inboxTxOf(tx),
  async lockRoutine(routineId) {
    return lockRoutineIn({ tx, routineId })
  },
  async readRoutine(routineId) {
    return readRoutineIn({ tx, routineId })
  },
  async advanceRoutine(params) {
    return advanceRoutineIn({ tx, ...params })
  },
  async insertRoutineRun(params) {
    await insertRoutineRunIn({ tx, ...params })
  },
  async insertRoutine(row) {
    await insertRoutineIn({ tx, row })
  },
  async updateRoutine(row) {
    await updateRoutineIn({ tx, row })
  },
  async deleteRoutine(routineId) {
    await deleteRoutineIn({ tx, routineId })
  },
  async claimEffectReceipt(params) {
    const claim = await claimEffectReceiptIn({ tx, ...params })
    if (claim.kind === 'claimed') return { kind: 'claimed' }
    return { kind: 'replayed', result: jsonValueSchema.parse(claim.result) }
  },
  async readEffectReceipt(params) {
    const result = await readEffectReceiptIn({ tx, ...params })
    return result === null || result === undefined ? undefined : jsonValueSchema.parse(result)
  },
  async completeEffectReceipt(params) {
    await completeEffectReceiptIn({ tx, ...params })
  },
})

export const controlTxOf = (tx: Tx): ControlTx => ({
  ...sessionTxOf(tx),
  ...threadTxOf(tx),
  ...contentTxOf(tx),
  ...checkpointTxOf(tx),
  ...pullRequestTxOf(tx),
  ...subscriptionTxOf(tx),
  ...mcpTaskTxOf(tx),
  ...backlogTxOf(tx),
  ...routineKpiTxOf(tx),
  ...factoryTxOf(tx),
  ...coordinationTxOf(tx),
})
