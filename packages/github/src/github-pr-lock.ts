import { lockAdvisoryXact, type Tx } from '@dltech/atlas-db'

import { normalizedPrRepo } from '@dltech/atlas-core'

const LOCK_NAMESPACE = 'gh-pr:'

export type PrScopeTx = Tx & { readonly prScope: unique symbol }

export async function lockPrScope(args: { tx: Tx; repoFullName: string }): Promise<PrScopeTx> {
  const key = `${LOCK_NAMESPACE}${normalizedPrRepo(args.repoFullName)}`
  await lockAdvisoryXact({ tx: args.tx, key })
  return args.tx as PrScopeTx
}
