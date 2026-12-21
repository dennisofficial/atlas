import { repoIdentityOf } from '@dltech/atlas-core'
import { pullRequestDisplayOf, type PullRequestDisplay } from '@dltech/atlas-plugin-github/core'
import {
  bellCommandOf,
  pullRequestFactsOf,
  pullRequestRowOf,
  subscriptionOf,
  type BellCommand,
  type PullRequestEntry,
  type SubscriptionRow,
} from '@dltech/atlas-session-details'

export type PullRequestRowView = {
  key: string
  title: string
  meta: string
  url: string
  number: number
  display: PullRequestDisplay
  watching: boolean
  bell: BellCommand
  bellLabel: string
}

const metaOf = (args: {
  entry: PullRequestEntry
  label: string
  branch: string
  checkoutBranch: string | undefined
  via: string | undefined
  polled: boolean
}): string => {
  const { entry, label, branch, checkoutBranch, via, polled } = args
  const repo = repoIdentityOf(entry.repo) ?? entry.repo
  const parts = [entry.title === undefined ? repo : `${repo}${label}`]
  if (branch !== '' && branch !== checkoutBranch) parts.push(branch)
  if (via !== undefined) parts.push(via)
  if (polled) parts.push('polled')
  return parts.join(', ')
}

export const pullRequestRowViewOf = (args: {
  entry: PullRequestEntry
  checkoutBranch: string | undefined
  subscriptionRows: readonly SubscriptionRow[]
}): PullRequestRowView => {
  const { entry, checkoutBranch, subscriptionRows } = args
  const row = pullRequestRowOf(entry)
  const subscription = subscriptionOf({ entry, rows: subscriptionRows })
  const watching = subscription !== undefined
  return {
    key: row.key,
    title: entry.title ?? row.label,
    meta: metaOf({
      entry,
      label: row.label,
      branch: row.branch,
      checkoutBranch,
      via: row.via,
      polled: row.polled,
    }),
    url: row.url,
    number: entry.number,
    display: pullRequestDisplayOf(pullRequestFactsOf(entry)),
    watching,
    bell: bellCommandOf({ entry, subscription }),
    bellLabel: `${watching ? 'Unsubscribe from' : 'Subscribe to'} ${row.label}`,
  }
}
