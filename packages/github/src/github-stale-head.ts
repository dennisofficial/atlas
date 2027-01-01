import { HEAD_SETTLED_AFTER_MS } from '@dltech/atlas-core'
import { and, or, type Row } from '@dltech/atlas-db'

import { repoPattern } from './github-pr-identity'
import type { PrScopeTx } from './github-pr-lock'
import { GithubPrOutboxWriter } from './github-pr-outbox'

export type CheckedHead = { branch: string | null; prNumbers: readonly number[] }

export async function queueStaleHeadReads(args: {
  tx: PrScopeTx
  repoFullName: string
  headSha: string
  head: CheckedHead | undefined
  matched: number
}): Promise<string[]> {
  const ids: string[] = []
  if (args.matched > 0 || args.head === undefined) return ids
  for (const pr of await openPrsOnAnotherHead({ ...args, head: args.head })) {
    const seen = await args.tx.orm.public.GithubPrHeadCheck.where({
      repoFullName: args.repoFullName,
      prNumber: pr.prNumber,
      headSha: args.headSha,
    }).first()
    if (seen !== null) continue
    ids.push(
      ...(await GithubPrOutboxWriter.write({
        tx: args.tx,
        repoFullName: args.repoFullName,
        prNumber: pr.prNumber,
        effects: [
          {
            kind: 'mergeability-refresh',
            payload: { repoFullName: args.repoFullName, prNumber: pr.prNumber },
            dedupeKey: `head-read:${args.repoFullName}#${pr.prNumber}:${args.headSha}:${ageOf(pr)}`,
          },
        ],
      })),
    )
  }

  return ids
}

const ageOf = (pr: Row<'GithubPrState'>): 'early' | 'settled' =>
  Date.now() - (pr.pullUpdatedAt?.getTime() ?? 0) >= HEAD_SETTLED_AFTER_MS ? 'settled' : 'early'

async function openPrsOnAnotherHead(args: {
  tx: PrScopeTx
  repoFullName: string
  headSha: string
  head: CheckedHead
}): Promise<Row<'GithubPrState'>[]> {
  const { branch, prNumbers } = args.head
  if ((branch === null || branch === '') && prNumbers.length === 0) return []
  const open = args.tx.orm.public.GithubPrState.where((pr) =>
    pr.repoFullName.ilike(repoPattern(args.repoFullName)),
  )
    .where((pr) => pr.headSha.neq(args.headSha))
    .where((pr) => or(pr.state.eq('open'), pr.state.eq('draft')))
  const byNumber =
    prNumbers.length === 0 ? [] : await open.where((pr) => pr.prNumber.in([...prNumbers])).all()
  const byBranch =
    branch === null || branch === ''
      ? []
      : await open
          .where((pr) => and(pr.headBranch.eq(branch), pr.headRepoFullName.eq(args.repoFullName)))
          .all()

  return [...new Map([...byNumber, ...byBranch].map((pr) => [pr.prNumber, pr])).values()]
}
