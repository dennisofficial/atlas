import { normalizedPrRepo } from '@dltech/atlas-core'
import type { Tx } from '@dltech/atlas-db'

import type { ReleasePullRequestTrackingParams, TrackingTarget, TrackingTargetKind } from '../port'
import { linkedItemTrackingEndOf } from '../tracked-pull-requests'
import { expiryInstantOf } from './no-expiry'

type Key = {
  userId: string
  kind: TrackingTargetKind
  repoFullName: string
  branch: string
  prNumber: number
}

const keyOf = (params: TrackingTarget): Key => ({
  userId: params.userId,
  kind: params.kind,
  repoFullName: normalizedPrRepo(params.repoFullName),
  branch: params.branch,
  prNumber: params.prNumber ?? 0,
})

export const upsertTrackingTargetIn = async (
  params: TrackingTarget & { tx: Tx },
): Promise<void> => {
  const key = keyOf(params)
  const liveUntil = expiryInstantOf(params.liveUntil)
  await params.tx.orm.public.GithubTrackingTarget.upsert({
    conflictOn: {
      userId: key.userId,
      kind: key.kind,
      repoFullName: key.repoFullName,
      branch: key.branch,
      prNumber: key.prNumber,
    },
    create: { ...key, liveUntil },
    update: { liveUntil },
  })
}

export const releasePullRequestTrackingIn = async (
  params: ReleasePullRequestTrackingParams & { tx: Tx },
): Promise<void> => {
  const repoFullName = normalizedPrRepo(params.repoFullName)
  const itemUntil = linkedItemTrackingEndOf(params.at)
  await params.tx.execute(
    params.tx.raw.sql`
    UPDATE "public"."GithubTrackingTarget"
    SET "liveUntil" = CASE WHEN EXISTS (
        SELECT 1 FROM "public"."BacklogItem" i
        JOIN "public"."Project" p ON p."id" = i."projectId"
        WHERE p."ownerUserId" = ${params.userId}
          AND i."prRepo" = ${repoFullName}
          AND i."prNumber" = ${params.prNumber}::int
          AND i."prState" = 'open'
      ) THEN ${itemUntil}::timestamptz ELSE ${params.at}::timestamptz END
    WHERE "userId" = ${params.userId}
      AND "kind" = 'pull-request'
      AND "repoFullName" = ${repoFullName}
      AND "branch" = ''
      AND "prNumber" = ${params.prNumber}::int
      AND NOT EXISTS (
        SELECT 1 FROM "public"."GithubSubscription"
        WHERE "userId" = ${params.userId}
          AND "repoFullName" = ${repoFullName}
          AND "prNumber" = ${params.prNumber}::int
          AND "liveUntil" > ${params.at}::timestamptz
      )
  `
      .affectedCount()
      .build(),
  )
}
