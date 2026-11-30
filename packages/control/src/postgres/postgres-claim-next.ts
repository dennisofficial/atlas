import type { Tx } from '@dltech/atlas-db'
import { claimGrant } from '@dltech/atlas-core'

import type { ClaimedBatch } from '../port'

import { claimCandidatesIn } from './postgres-claim-candidates'
import { writeLeasesIn } from './postgres-leases'
import { hostPresentIn } from './postgres-presence'

export const claimNeedingIn = async (params: {
  tx: Tx
  hostId: number
  now: string
  limit: number
}): Promise<ClaimedBatch> => {
  const { tx } = params
  if (!(await hostPresentIn({ tx, hostId: params.hostId })))
    return { leases: [], nextRetryAt: null }
  const { leases, nextRetryAt } = await claimCandidatesIn({
    tx,
    now: params.now,
    limit: params.limit,
  })
  const successions = leases.map((current) => ({
    lease: claimGrant({ lease: current, hostId: params.hostId, now: params.now }),
    expectedEpoch: current.epoch,
  }))
  const written = await writeLeasesIn({ tx, successions })
  return {
    leases: successions
      .filter(({ lease }) => written.has(lease.sessionId))
      .map(({ lease }) => lease),
    nextRetryAt,
  }
}
