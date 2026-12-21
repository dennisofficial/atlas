import { ERepoTracking, normalizedPrRepo } from '@dltech/atlas-core'

import { theme } from './theme'
import type { ThreadChip } from './threads-model'

export enum EThreadFocus {
  Rows = 'rows',
  Notice = 'notice',
}

export enum ENoticeAction {
  Install = 'install',
  Dismiss = 'dismiss',
}

export const NOTICE_ACTIONS: readonly ENoticeAction[] = [
  ENoticeAction.Install,
  ENoticeAction.Dismiss,
]

export const NOTICE_ACTION_LABEL: Record<ENoticeAction, string> = {
  [ENoticeAction.Install]: 'Install Atlas GitHub App',
  [ENoticeAction.Dismiss]: 'Dismiss',
}

export const POLLING_NOTICE_TEXT = 'Polling: up to 5 min for PR updates'

export const POLLED_LABEL = 'Polled'

export type RepoTrackingEntry = {
  repoFullName: string
  tracking: ERepoTracking
  installUrl?: string | undefined
}

export type RepoTrackingLookup = {
  isPolled: (repo: string) => boolean
  installUrlOf: (repo: string) => string | undefined
}

export type PollingNotice = { repoFullName: string; installUrl: string }

export type ThreadPullRequest = {
  repo: string
  number: number
  checks: { running: number; passed: number; failed: number } | null
}

export const emptyRepoTracking: RepoTrackingLookup = {
  isPolled: () => false,
  installUrlOf: () => undefined,
}

export function repoTrackingOf(entries: readonly RepoTrackingEntry[]): RepoTrackingLookup {
  const byRepo = new Map(
    entries.map((entry) => [normalizedPrRepo(entry.repoFullName), entry] as const),
  )
  const entryOf = (repo: string): RepoTrackingEntry | undefined =>
    byRepo.get(normalizedPrRepo(repo))

  return {
    isPolled: (repo) => entryOf(repo)?.tracking === ERepoTracking.Polled,
    installUrlOf: (repo) => entryOf(repo)?.installUrl,
  }
}

export function pollingNoticeOf(args: {
  repos: readonly string[]
  tracking: RepoTrackingLookup
}): PollingNotice | undefined {
  for (const repo of args.repos) {
    const installUrl = args.tracking.installUrlOf(repo)
    if (installUrl !== undefined) return { repoFullName: normalizedPrRepo(repo), installUrl }
  }
  return undefined
}

const PASSED = '✓'

const FAILED = '✗'

const chipLabelOf = (pullRequest: ThreadPullRequest): string => {
  const checks = pullRequest.checks
  const tallies: string[] = []
  if (checks !== null && checks.passed > 0) tallies.push(`${checks.passed}${PASSED}`)
  if (checks !== null && checks.failed > 0) tallies.push(`${checks.failed}${FAILED}`)
  const head = `#${pullRequest.number}`
  return tallies.length === 0 ? head : `${head}  ${tallies.join(' ')}`
}

const chipToneOf = (pullRequest: ThreadPullRequest): { ground: string; ink: string } => {
  const checks = pullRequest.checks
  if (checks !== null && checks.failed > 0) return { ground: theme.error, ink: theme.appBg }
  if (checks !== null && checks.running > 0) return { ground: theme.warn, ink: theme.appBg }
  if (checks !== null && checks.passed > 0) return { ground: theme.ok, ink: theme.appBg }
  return { ground: theme.selectedBg, ink: theme.body }
}

export function threadChipsOf(args: {
  pullRequest: ThreadPullRequest | undefined
  polled: boolean
}): readonly ThreadChip[] {
  const { pullRequest } = args
  if (pullRequest === undefined) return []

  const tone = chipToneOf(pullRequest)
  const chips: ThreadChip[] = [
    { label: chipLabelOf(pullRequest), ground: tone.ground, ink: tone.ink },
  ]
  if (args.polled) chips.push({ label: POLLED_LABEL, ground: theme.selectedBg, ink: theme.meta })
  return chips
}

export function chipsByThread(args: {
  rows: readonly { threadId: string; pullRequest?: ThreadPullRequest | undefined }[]
  tracking: RepoTrackingLookup
}): ReadonlyMap<string, readonly ThreadChip[]> {
  const chips = new Map<string, readonly ThreadChip[]>()
  for (const row of args.rows) {
    const listed = threadChipsOf({
      pullRequest: row.pullRequest,
      polled: row.pullRequest !== undefined && args.tracking.isPolled(row.pullRequest.repo),
    })
    if (listed.length > 0) chips.set(row.threadId, listed)
  }
  return chips
}

export const reposOfRows = (
  rows: readonly { pullRequest?: ThreadPullRequest | undefined }[],
): readonly string[] =>
  rows.flatMap((row) => (row.pullRequest === undefined ? [] : [row.pullRequest.repo]))

export const actionIndexAfter = (args: { index: number; count: number; delta: number }): number =>
  Math.min(Math.max(0, args.index + Math.trunc(args.delta)), Math.max(0, args.count - 1))
