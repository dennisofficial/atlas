import { db, type Row } from '@dltech/atlas-db'
import { EPrState, normalizedPrRepo } from '@dltech/atlas-core'

import { branchRoutingOf, subscriberWhereOf } from './github-delivery-routing'

export const stateOf = (target: Row<'GithubTrackingTarget'>) =>
  db.orm.public.GithubPrState.where({
    repoFullName: normalizedPrRepo(target.repoFullName),
    prNumber: target.prNumber,
  }).first()

export type StateReader = () => ReturnType<typeof stateOf>

export const stateReaderOf = (target: Row<'GithubTrackingTarget'>): StateReader => {
  let held: ReturnType<StateReader> | undefined
  return () => (held ??= stateOf(target))
}

export async function subscribed(args: {
  target: Row<'GithubTrackingTarget'>
  state: StateReader
}): Promise<boolean> {
  if (args.target.prNumber <= 0) return false
  const repoFullName = normalizedPrRepo(args.target.repoFullName)
  const pr = await args.state()
  const routing = branchRoutingOf({
    baseRepoFullName: repoFullName,
    headBranch: pr?.headBranch ?? '',
    headRepoFullName: pr?.headRepoFullName ?? null,
  })
  const row = await db.orm.public.GithubSubscription.where(
    subscriberWhereOf({ repoFullName, prNumber: args.target.prNumber, routing }),
  ).first()
  return row !== null && row !== undefined
}

export const closedOf = async (state: StateReader): Promise<boolean> => {
  const pr = await state()
  return pr !== null && pr !== undefined && pr.state === EPrState.Closed
}
