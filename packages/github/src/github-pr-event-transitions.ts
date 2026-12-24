import { EPrEventKind, type GithubPrEventPayload } from './github-realtime.types'

export type PrTransitionSnapshot = {
  state: string
  headSha: string
  checksRunning: number
  checksPassed: number
  checksFailed: number
  checksIgnored: number
  mergeable: boolean | null
  mergeClean?: boolean | null
  missingRequiredChecks?: number
}

export type PrTransitionEvent = {
  kind: EPrEventKind
  payload: GithubPrEventPayload
  dedupeKey: string
}

function completedCount(snapshot: PrTransitionSnapshot): number {
  return snapshot.checksPassed + snapshot.checksFailed + snapshot.checksIgnored
}

function hasChecks(snapshot: PrTransitionSnapshot): boolean {
  return snapshot.checksRunning > 0 || completedCount(snapshot) > 0
}

/**
 * A head is settled only when nothing runs, something completed, and every status check the base
 * branch requires has reported on this head: GitHub opens a commit status stream and its check-run
 * stream separately, so a Vercel status landing first reads "nothing running" while the required
 * `ci` check run has not appeared yet. REST `mergeable` says only that the PR has no conflicts;
 * GitHub's `mergeable_state` is what separates a mergeable PR from a blocked one.
 */
export function headSettled(snapshot: PrTransitionSnapshot): boolean {
  return (
    snapshot.checksRunning === 0 &&
    completedCount(snapshot) > 0 &&
    (snapshot.missingRequiredChecks ?? 0) === 0
  )
}

/**
 * A green verdict closing CI is where "mergeable" belongs, so the two arrive as one notice: a PR
 * that turns mergeable while checks run, or after they settled, never gets a second line saying so.
 */
export function verdictMergeability(next: PrTransitionSnapshot): { mergeable?: true } {
  return next.mergeClean === true ? { mergeable: true } : {}
}

/**
 * The boundaries the new snapshot crossed; a steady-state re-read emits nothing. CI verdicts are
 * not among them: the per-head ledger (github-pr-head-checks.ts) owes those on any settled
 * observation. A conflict is announced the moment it appears, while turning mergeable rides the
 * verdict that closes CI.
 */
export function transitionsOf(args: {
  prior: PrTransitionSnapshot
  next: PrTransitionSnapshot
  url: string
  repoFullName: string
  prNumber: number
}): PrTransitionEvent[] {
  const { prior, next, url, repoFullName, prNumber } = args
  const events: PrTransitionEvent[] = []
  const keyOf = (kind: EPrEventKind, value: string) =>
    [repoFullName, prNumber, next.headSha, kind, value].join(':')

  const mergeable = next.mergeable
  if (
    mergeable !== null &&
    mergeable !== prior.mergeable &&
    (mergeable === false || !hasChecks(next))
  ) {
    events.push({
      kind: EPrEventKind.Mergeability,
      payload: { url, headSha: next.headSha, mergeable },
      dedupeKey: keyOf(EPrEventKind.Mergeability, String(mergeable)),
    })
  }

  if (prior.state !== next.state && (next.state === 'merged' || next.state === 'closed')) {
    events.push({
      kind: EPrEventKind.State,
      payload: { url, headSha: next.headSha, state: next.state },
      dedupeKey: keyOf(EPrEventKind.State, next.state),
    })
  }

  return events
}
