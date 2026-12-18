import { randomUUID } from 'node:crypto'
import { and, db, or, type Row, type Tx } from '@dltech/atlas-db'
import {
  EPrState,
  ETargetKind,
  ETargetOutcome,
  ETrackingTransport,
  nextDueOf,
} from '@dltech/atlas-core'

export const CLAIM_BATCH = 200
export const CLAIM_LEASE_MS = 2 * 60 * 1_000
export const PULL_FINISH_GRACE_MS = 10 * 60 * 1_000

export const leaseNeedsRenewal = (args: { leaseUntil: Date; now: Date }): boolean =>
  args.leaseUntil.getTime() - args.now.getTime() < CLAIM_LEASE_MS / 2

export type ClaimedTarget = Row<'GithubTrackingTarget'> & {
  leaseUntil: Date
  leaseToken: string
}

const finishingTargets = async (args: {
  tx: Tx
  now: Date
  limit: number
}): Promise<Row<'GithubTrackingTarget'>[]> => {
  if (args.limit <= 0) return []
  return args.tx.orm.public.GithubTrackingTarget.where((target) =>
    and(
      target.kind.eq(ETargetKind.PullRequest),
      target.prNumber.gt(0),
      target.liveUntil.lte(args.now),
      target.liveUntil.gt(new Date(args.now.getTime() - PULL_FINISH_GRACE_MS)),
      target.nextDueAt.lte(args.now),
    ),
  )
    .where((target) => or(target.leaseUntil.isNull(), target.leaseUntil.lt(args.now)))
    .where((target, { fns }) =>
      fns.raw`NOT EXISTS (
        SELECT 1 FROM "public"."GithubPrState" settled
         WHERE settled."repoFullName" = ${target.repoFullName}
           AND settled."prNumber" = ${target.prNumber}
           AND settled."state" IN (${EPrState.Merged}, ${EPrState.Closed})
      )`.returns('pg/bool@1'),
    )
    .orderBy((target) => target.nextDueAt.asc())
    .limit(args.limit)
    .forUpdate({ skipLocked: true })
    .all()
}

export const claimedTargets = (args: { now: Date; limit: number }) =>
  db.transaction(async (tx) => {
    const due = await tx.orm.public.GithubTrackingTarget.where((target) =>
      and(target.liveUntil.gt(args.now), target.nextDueAt.lte(args.now)),
    )
      .where((target) => or(target.leaseUntil.isNull(), target.leaseUntil.lt(args.now)))
      .orderBy((target) => target.nextDueAt.asc())
      .limit(args.limit)
      .forUpdate({ skipLocked: true })
      .all()
    const finishing = await finishingTargets({
      tx,
      now: args.now,
      limit: args.limit - due.length,
    })
    const claimed = [...due, ...finishing]
    if (claimed.length === 0) return []
    const leaseUntil = new Date(args.now.getTime() + CLAIM_LEASE_MS)
    const leaseToken = randomUUID()
    await tx.orm.public.GithubTrackingTarget.where((target) =>
      target.id.in(claimed.map((row) => row.id)),
    ).updateAndCount({ leaseUntil, leaseToken })
    return claimed.map((row): ClaimedTarget => ({ ...row, leaseUntil, leaseToken }))
  })

export const renewClaim = (args: { id: string; leaseToken: string; now: Date }): Promise<number> =>
  db.orm.public.GithubTrackingTarget.where({
    id: args.id,
    leaseToken: args.leaseToken,
  }).updateAndCount({ leaseUntil: new Date(args.now.getTime() + CLAIM_LEASE_MS) })

export const releaseTarget = (args: {
  id: string
  leaseToken: string
  attemptedAt: Date
  nextDueAt: Date
  failures: number
}): Promise<number> =>
  db.orm.public.GithubTrackingTarget.where({
    id: args.id,
    leaseToken: args.leaseToken,
  }).updateAndCount({
    attemptedAt: args.attemptedAt,
    nextDueAt: args.nextDueAt,
    failures: args.failures,
    leaseUntil: null,
    leaseToken: null,
  })

const graceDeadlineMsOf = (args: { liveUntil: Date; now: Date }): number =>
  args.liveUntil.getTime() <= args.now.getTime()
    ? args.liveUntil.getTime() + PULL_FINISH_GRACE_MS
    : args.liveUntil.getTime()

export const settleTarget = (args: {
  target: ClaimedTarget
  now: Date
  transport: ETrackingTransport
  outcome: ETargetOutcome
  subscribed?: boolean | undefined
  retryAtMs?: number | undefined
  mergedAtMs?: number | undefined
}): Promise<number> => {
  const due = nextDueOf({
    nowMs: args.now.getTime(),
    kind: args.target.kind === 'head' ? ETargetKind.Head : ETargetKind.PullRequest,
    transport: args.transport,
    lookedUp: args.target.lookedUpAt !== null,
    subscribed: args.subscribed,
    outcome: args.outcome,
    failures: args.target.failures,
    retryAtMs: args.retryAtMs,
    liveUntilMs: graceDeadlineMsOf({ liveUntil: args.target.liveUntil, now: args.now }),
    mergedAtMs: args.mergedAtMs,
  })
  return releaseTarget({
    id: args.target.id,
    leaseToken: args.target.leaseToken,
    attemptedAt: args.now,
    nextDueAt: new Date(due.nextDueAt),
    failures: due.failures,
  })
}

export const markRepoTargetsDue = (args: { repoFullName: string; now: Date }): Promise<number> =>
  db.orm.public.GithubTrackingTarget.where((target) =>
    target.repoFullName.ilike(args.repoFullName.toLowerCase()),
  ).updateAndCount({ nextDueAt: args.now })

export const markReposTargetsDue = (args: {
  repoFullNames: readonly string[]
  now: Date
}): Promise<number> => {
  const repoFullNames = [...new Set(args.repoFullNames.map((repo) => repo.toLowerCase()))]
  if (repoFullNames.length === 0) return Promise.resolve(0)
  return db.orm.public.GithubTrackingTarget.where((target) =>
    target.repoFullName.in(repoFullNames),
  ).updateAndCount({ nextDueAt: args.now })
}
