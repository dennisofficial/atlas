import {
  EPullReadTiming,
  instantOf,
  pullReadsDueOf,
  pullShapeOf,
  type PrObservation,
  type PullSample,
} from '@dltech/atlas-core'
import { and, or, type Row } from '@dltech/atlas-db'

import { repoPattern } from './github-pr-identity'
import type { PrScopeTx } from './github-pr-lock'
import { GithubPrOutboxWriter, type PrOutboxEffect } from './github-pr-outbox'

export const PULL_READ_AGAIN_AFTER_MS = 5 * 60 * 1_000

export type CheckedHead = { branch: string | null; prNumbers: readonly number[] }

function pullReadEffectOf(args: {
  repoFullName: string
  prNumber: number
  key: string
  timing: EPullReadTiming
}): PrOutboxEffect {
  const { repoFullName, prNumber, timing } = args

  return {
    kind: 'mergeability-refresh',
    payload: { repoFullName, prNumber, answersDisagreement: true },
    dedupeKey: `pull-read:${repoFullName}#${prNumber}:${args.key}:${timing}`,
    ...(timing === EPullReadTiming.Later
      ? { notBefore: new Date(Date.now() + PULL_READ_AGAIN_AFTER_MS) }
      : {}),
  }
}

export function disagreementReadEffectsOf(args: {
  repoFullName: string
  prNumber: number
  held: PullSample | null
  observations: readonly PrObservation[]
}): PrOutboxEffect[] {
  const { repoFullName, prNumber, held } = args

  return args.observations.flatMap((observation) => {
    if (observation.kind !== 'pull' || held === null) return []
    const shapes = [pullShapeOf(held), pullShapeOf(observation.sample)].sort().join('|')
    const key = `${instantOf(held.pullUpdatedAt)}:${shapes}:${instantOf(held.readAt) ?? 0}`

    return pullReadsDueOf({ held, incoming: observation.sample }).map((timing) =>
      pullReadEffectOf({ repoFullName, prNumber, key, timing }),
    )
  })
}

export async function queueUnstoredHeadReads(args: {
  tx: PrScopeTx
  repoFullName: string
  headSha: string
  head: CheckedHead | undefined
  matched: number
}): Promise<string[]> {
  const ids: string[] = []
  if (args.matched > 0 || args.head === undefined) return ids
  for (const pr of await openPrsOnAnotherHead({ ...args, head: args.head })) {
    const key = `head:${args.headSha}:${pr.headSha}:${pr.pullUpdatedAt?.getTime() ?? 0}`
    ids.push(
      ...(await GithubPrOutboxWriter.write({
        tx: args.tx,
        repoFullName: args.repoFullName,
        prNumber: pr.prNumber,
        effects: [EPullReadTiming.Now, EPullReadTiming.Later].map((timing) =>
          pullReadEffectOf({
            repoFullName: args.repoFullName,
            prNumber: pr.prNumber,
            key,
            timing,
          }),
        ),
      })),
    )
  }

  return ids
}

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
