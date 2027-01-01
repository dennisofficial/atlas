import { lockPullRequestsIn } from '@dltech/atlas-control/postgres'
import type { Tx } from '@dltech/atlas-db'

export type PrScopeTx = Tx & { readonly prScope: unique symbol }

export async function lockPrScope(args: { tx: Tx; repoFullName: string }): Promise<PrScopeTx> {
  await lockPullRequestsIn({ tx: args.tx, repo: args.repoFullName })
  return args.tx as PrScopeTx
}
