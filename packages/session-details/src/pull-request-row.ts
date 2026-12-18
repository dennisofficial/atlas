import {
  checksTallyOf,
  entryHasConflicts,
  entryIsSettled,
  type ChecksTally,
} from './pull-request-facts'
import { pullRequestKeyOf, type PullRequestEntry } from './pull-request-entry'

export type PullRequestRow = {
  key: string
  label: string
  title: string | undefined
  url: string
  branch: string
  state: string | undefined
  checks: ChecksTally | undefined
  conflicts: boolean
  mergeQueued: boolean
  autoMerge: boolean
  polled: boolean
  via: string | undefined
}

export function pullRequestRowOf(entry: PullRequestEntry): PullRequestRow {
  return {
    key: pullRequestKeyOf(entry),
    label: `#${entry.number}`,
    title: entry.title?.trim() || undefined,
    url: entry.url,
    branch: entry.branch,
    state: entry.state,
    checks: entryIsSettled(entry) ? undefined : checksTallyOf(entry),
    conflicts: entryHasConflicts(entry),
    mergeQueued: entry.mergeQueued === true,
    autoMerge: entry.autoMerge === true,
    polled: entry.polled === true,
    via: entry.via?.title ? `via ${entry.via.title}` : undefined,
  }
}
