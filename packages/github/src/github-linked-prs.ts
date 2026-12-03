import { normalizedPrRepo } from '@dltech/atlas-core'
import { and, db, or } from '@dltech/atlas-db'
import { dtoOf } from './github-delivery-routing'
import type { GithubPrStateDto } from './github-realtime.types'
import { prIdentity } from './github-pr-identity'

export type LinkedPr = {
  repoFullName: string
  prNumber: number
  userIds: string[]
}

export async function cachedPrStates(
  prs: readonly {
    repoFullName: string
    prNumber: number
  }[],
): Promise<GithubPrStateDto[]> {
  const pairs = [
    ...new Map(
      prs.map((pr) => [
        prIdentity(pr),
        { repoFullName: normalizedPrRepo(pr.repoFullName), prNumber: pr.prNumber },
      ]),
    ).values(),
  ]
  if (pairs.length === 0) return []
  const rows = await db.orm.public.GithubPrState.where((state) =>
    or(
      ...pairs.map((pair) =>
        and(state.repoFullName.eq(pair.repoFullName), state.prNumber.eq(pair.prNumber)),
      ),
    ),
  )
    .orderBy((state) => state.updatedAt.asc())
    .all()
  return rows.map((row) => ({
    ...dtoOf(row),
    repoFullName: normalizedPrRepo(row.repoFullName),
  }))
}
