import { normalizedPrRepo } from '@dltech/atlas-core'
import { lockAdvisoryXact, type Tx } from '@dltech/atlas-db'

import type { PrHead, PrRef } from '../port'

const LOCK_NAMESPACE = 'gh-pr:'
const HEAD_LOCK_NAMESPACE = 'gh-pr-head:'

export const lockPullRequestsIn = async (args: { tx: Tx; repo: string }): Promise<void> => {
  await lockAdvisoryXact({ tx: args.tx, key: `${LOCK_NAMESPACE}${normalizedPrRepo(args.repo)}` })
}

export const lockPullRequestHeadsIn = async (args: {
  tx: Tx
  heads: readonly PrHead[]
}): Promise<void> => {
  const keys = args.heads.map(
    ({ headRepo, branch }) => `${HEAD_LOCK_NAMESPACE}${normalizedPrRepo(headRepo)}:${branch}`,
  )
  for (const key of [...new Set(keys)].sort()) await lockAdvisoryXact({ tx: args.tx, key })
}

export const pullRequestStateIn = async (args: PrRef & { tx: Tx }): Promise<string | undefined> => {
  const row = await args.tx.orm.public.GithubPrState.select('state').first({
    repoFullName: normalizedPrRepo(args.repo),
    prNumber: args.number,
  })
  return row?.state
}

export const openPullRequestsOfBranchesIn = async (args: {
  tx: Tx
  sessionId: string
  since: string
}): Promise<PrRef[]> => {
  const { tx, sessionId, since } = args
  const rows = await tx.query(
    tx.raw.sql`SELECT DISTINCT p."repoFullName" AS "repo", p."prNumber" AS "number"
      FROM "public"."SessionBranch" b
      JOIN "public"."GithubPrState" p
        ON p."headRepoFullName" = b."headRepo" AND p."headBranch" = b."branch"
      WHERE b."sessionId" = ${sessionId}
        AND b."firstSeenAt" >= ${since}::timestamptz
        AND p."state" IN ('open', 'draft')`
      .returnsRow({ repo: 'pg/text@1', number: 'pg/int4@1' })
      .build(),
  )
  return rows.map(({ repo, number }) => ({ repo, number }))
}
