import { followPullRequestIn } from '@dltech/atlas-control'
import {
  announcePullRequestChangesIn,
  controlTxOf,
  sessionsTrackingHeadIn,
  sessionsTrackingPullRequestIn,
} from '@dltech/atlas-control/postgres'
import { storedPrColumnsOf, type EStoredChecksState, type PrFoldState } from '@dltech/atlas-core'
import type { Row } from '@dltech/atlas-db'

import type { PrScopeTx } from './github-pr-lock'

export async function writePrProvenance(args: {
  tx: PrScopeTx
  repoFullName: string
  prNumber: number
  state: PrFoldState
}): Promise<Row<'GithubPrState'> | null> {
  const columns = storedPrColumnsOf(args.state)
  if (columns === null) return null

  return await args.tx.orm.public.GithubPrState.where({
    repoFullName: args.repoFullName,
    prNumber: args.prNumber,
  }).update({
    pullUpdatedAt: columns.pullUpdatedAt,
    pullReadAt: columns.pullReadAt,
    closedAt: columns.closedAt,
    mergedAt: columns.mergedAt,
    mergeable: columns.mergeable,
    mergeClean: columns.mergeClean,
    mergeableHeadSha: columns.mergeableHeadSha,
    mergeableBaseRef: columns.mergeableBaseRef,
    mergeableObservedAt: columns.mergeableObservedAt,
  })
}

export async function writePrStateRow(args: {
  tx: PrScopeTx
  repoFullName: string
  prNumber: number
  state: PrFoldState
  checksState: EStoredChecksState | null
  checksExpected: number
  mergeQueued: boolean
  autoMerge: boolean
  stored: Row<'GithubPrState'> | null
}): Promise<Row<'GithubPrState'>> {
  const columns = storedPrColumnsOf(args.state)
  if (columns === null) throw new Error('an applied fold always holds a pull')
  const checks = args.state.checks
  const fields = {
    ...columns,
    checksRunning: checks?.running ?? 0,
    checksPassed: checks?.passed ?? 0,
    checksFailed: checks?.failed ?? 0,
    checksIgnored: checks?.ignored ?? 0,
    checksExpected: args.checksExpected,
    checksState: args.checksState,
    mergeQueued: args.mergeQueued,
    autoMerge: args.autoMerge,
    updatedAt: new Date(),
    version: (args.stored?.version ?? 0) + 1,
  }
  const row = await args.tx.orm.public.GithubPrState.upsert({
    conflictOn: { repoFullName: args.repoFullName, prNumber: args.prNumber },
    create: { repoFullName: args.repoFullName, prNumber: args.prNumber, ...fields },
    update: fields,
  })
  const tracked = [
    ...(row.headRepoFullName === null
      ? []
      : await sessionsTrackingHeadIn({
          tx: args.tx,
          headRepo: row.headRepoFullName,
          branch: row.headBranch,
        })),
    ...(await sessionsTrackingPullRequestIn({
      tx: args.tx,
      repo: row.repoFullName,
      number: row.prNumber,
    })),
  ]
  if (tracked.length > 0) {
    await announcePullRequestChangesIn({ tx: args.tx, sessionIds: [...new Set(tracked)] })
  }
  await followPullRequestIn({
    tx: controlTxOf(args.tx),
    pullRequest: {
      repo: row.repoFullName,
      number: row.prNumber,
      state: row.state,
      head:
        row.headRepoFullName === null
          ? null
          : { headRepo: row.headRepoFullName, branch: row.headBranch },
    },
    previousState: args.stored?.state ?? null,
    at: row.updatedAt.toISOString(),
  })

  return row
}
