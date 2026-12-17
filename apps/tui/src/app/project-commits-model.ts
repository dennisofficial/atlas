import type { ProjectCommitRow } from '../app/session-projects-api'
import { projectCommitAge } from '../ui/commit-age'

export type CommitChecks = ProjectCommitRow['checks']

export type CommitRow = {
  sha: string
  shortSha: string
  subject: string
  authors: string
  age: string
  verified: boolean
  checks: CommitChecks
  url: string
}

export const commitRowsOf = (args: {
  commits: readonly ProjectCommitRow[]
  now: number
}): readonly CommitRow[] =>
  args.commits.map((commit) => ({
    sha: commit.sha,
    shortSha: commit.sha.slice(0, 7),
    subject: commit.subject,
    authors: commit.authors.map((author) => author.name).join(', '),
    age: projectCommitAge({ committedAt: commit.committedAt, now: args.now }),
    verified: commit.verified,
    checks: commit.checks,
    url: commit.url,
  }))

export const CHECKS_LABELS: Record<Exclude<CommitChecks, null>, string> = {
  passing: 'checks passing',
  failing: 'checks failing',
  pending: 'checks pending',
}

export const commitChecksLabelOf = (checks: CommitChecks): string | null =>
  checks === null ? null : CHECKS_LABELS[checks]

export const commitVerifiedLabelOf = (verified: boolean): string | null =>
  verified ? 'verified' : null

export const movedCommitIndex = (args: { index: number; count: number; delta: number }): number => {
  if (args.count === 0) return 0
  return Math.max(0, Math.min(args.count - 1, args.index + args.delta))
}
