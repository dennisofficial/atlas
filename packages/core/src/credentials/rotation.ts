import {
  EProviderFailureKind,
  EProviderFailureScope,
  type NormalizedProviderFailure,
} from '../models/provider-failure'
import { EAccountStatus } from './account'

export type RotationAccount = {
  id: string
  provider: string
  kind: string
  status: string
  createdAt: string | Date
}

export const rotatesOn = (failure: NormalizedProviderFailure): boolean =>
  failure.kind === EProviderFailureKind.Quota && failure.scope === EProviderFailureScope.Credential

const createdAtMs = (account: RotationAccount): number =>
  typeof account.createdAt === 'string'
    ? Date.parse(account.createdAt)
    : account.createdAt.getTime()

const olderFirst = (left: RotationAccount, right: RotationAccount): number => {
  const byTime = createdAtMs(left) - createdAtMs(right)
  return byTime === 0 ? left.id.localeCompare(right.id) : byTime
}

export function nextRotationAccountOf<Row extends RotationAccount>(args: {
  accounts: readonly Row[]
  fromAccountId: string
  tried: readonly string[]
}): Row | undefined {
  const from = args.accounts.find((account) => account.id === args.fromAccountId)
  if (from === undefined) return undefined
  const siblings = args.accounts
    .filter((account) => account.provider === from.provider && account.kind === from.kind)
    .sort(olderFirst)
  const position = siblings.findIndex((account) => account.id === from.id)
  const ordered = [...siblings.slice(position + 1), ...siblings.slice(0, position)]
  return ordered.find(
    (account) => account.status !== EAccountStatus.Expired && !args.tried.includes(account.id),
  )
}
