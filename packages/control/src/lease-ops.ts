import {
  clearAttemptsIfEpoch,
  clearHoldIfEpoch,
  grant,
  holdLease,
  revoke,
  revokeIfEpoch,
  type Lease,
  type LeaseWriteResult,
  type RevokeResult,
} from '@dltech/atlas-core'

import { LeaseConflictError } from './errors'
import type { ControlStorePort, ControlTx } from './port'

export const initialLease = (params: { sessionId: string }): Lease => ({
  sessionId: params.sessionId,
  epoch: 0,
  holderHostId: null,
  wantsHolder: false,
  attempts: 0,
  retryAfter: null,
  holdUntil: null,
})

export class LeaseOps {
  private readonly store: ControlStorePort

  constructor(params: { store: ControlStorePort }) {
    this.store = params.store
  }

  async sharedLeaseOf(params: { tx: ControlTx; sessionId: string }): Promise<Lease> {
    return (await params.tx.shareLease(params.sessionId)) ?? initialLease(params)
  }

  async grant(params: { sessionId: string; hostId: number }): Promise<Lease> {
    const result = await this.mutateLease({
      sessionId: params.sessionId,
      decide: (lease) => ({
        ok: true,
        lease: grant({ lease, hostId: params.hostId }),
      }),
    })
    if (!result.ok) throw new LeaseConflictError(params.sessionId)
    return result.lease
  }

  async revokeIfEpoch(params: {
    sessionId: string
    wantsHolder: boolean
    epoch: number
    resetRetry?: boolean | undefined
  }): Promise<RevokeResult> {
    return this.mutateLease({
      sessionId: params.sessionId,
      wakeOnWrite: params.wantsHolder,
      decide: (lease) =>
        revokeIfEpoch({
          lease,
          wantsHolder: params.wantsHolder,
          epoch: params.epoch,
          resetRetry: params.resetRetry,
        }),
    })
  }

  async clearAttemptsIfEpoch(params: {
    sessionId: string
    epoch: number
  }): Promise<LeaseWriteResult> {
    return this.mutateLease({
      sessionId: params.sessionId,
      decide: (lease) => clearAttemptsIfEpoch({ lease, epoch: params.epoch }),
    })
  }

  async clearStartHold(params: { sessionId: string; epoch: number }): Promise<LeaseWriteResult> {
    return this.mutateLease({
      sessionId: params.sessionId,
      decide: (lease) => clearHoldIfEpoch({ lease, epoch: params.epoch }),
    })
  }

  async revoke(params: {
    sessionId: string
    wantsHolder: boolean
    holdUntil?: string | undefined
    resetRetry?: boolean | undefined
  }): Promise<Lease> {
    const result = await this.mutateLease({
      sessionId: params.sessionId,
      wakeOnWrite: params.wantsHolder,
      decide: (lease) => ({
        ok: true,
        lease:
          params.holdUntil === undefined
            ? revoke({
                lease,
                wantsHolder: params.wantsHolder,
                resetRetry: params.resetRetry,
              })
            : holdLease({
                lease: revoke({
                  lease,
                  wantsHolder: params.wantsHolder,
                  resetRetry: params.resetRetry,
                }),
                holdUntil: params.holdUntil,
              }),
      }),
    })
    if (!result.ok) throw new LeaseConflictError(params.sessionId)
    return result.lease
  }

  async currentLeaseIn(params: {
    tx: ControlTx
    sessionId: string
  }): Promise<{ lease: Lease; live: boolean }> {
    const { tx } = params
    const lease = (await tx.readLease(params.sessionId)) ?? initialLease(params)
    const live = lease.holderHostId !== null && (await tx.hostPresent(lease.holderHostId))
    return { lease, live }
  }

  async currentLeasesIn(params: {
    tx: ControlTx
    sessionIds: readonly string[]
  }): Promise<Map<string, { lease: Lease; live: boolean }>> {
    const { tx, sessionIds } = params
    const leases = new Map(
      (await tx.readLeases(sessionIds)).map((lease) => [lease.sessionId, lease]),
    )
    const hostIds = [
      ...new Set(
        [...leases.values()].flatMap((lease) =>
          lease.holderHostId === null ? [] : [lease.holderHostId],
        ),
      ),
    ]
    const present = await tx.hostsPresent(hostIds)
    return new Map(
      sessionIds.map((sessionId) => {
        const lease = leases.get(sessionId) ?? initialLease({ sessionId })
        const live = lease.holderHostId !== null && present.has(lease.holderHostId)
        return [sessionId, { lease, live }]
      }),
    )
  }

  async currentLease(params: { sessionId: string }): Promise<{ lease: Lease; live: boolean }> {
    return this.store.transact((tx) => this.currentLeaseIn({ tx, ...params }))
  }

  private async mutateLease(params: {
    sessionId: string
    wakeOnWrite?: boolean | undefined
    decide: (lease: Lease) => RevokeResult
  }): Promise<RevokeResult> {
    return this.store.transact(async (tx) => {
      const lease =
        (await tx.lockLease(params.sessionId)) ?? initialLease({ sessionId: params.sessionId })
      const result = params.decide(lease)
      if (!result.ok) return result
      const written = await tx.writeLease({
        lease: result.lease,
        expectedEpoch: lease.epoch,
      })
      if (!written) throw new LeaseConflictError(params.sessionId)
      await tx.announce({ sessionId: params.sessionId })
      if (params.wakeOnWrite === true) await tx.notifyWake(params.sessionId)
      return result
    })
  }
}
